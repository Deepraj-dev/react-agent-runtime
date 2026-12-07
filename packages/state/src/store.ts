import { createStateCopier } from "./snapshot.js";
import type { Data, Snapshot } from "./snapshot.js";

export type StateSelector<State, Selection> = (
  snapshot: Snapshot<State>,
) => Selection;
export type StatePatch<State> = {
  readonly [Key in keyof State]?: Snapshot<Required<State>[Key]>;
};
export type StateUpdate<State> =
  StatePatch<State> | StateSelector<State, StatePatch<State>>;

type Equality<Value> = (previous: Value, current: Value) => boolean;
type Listener<Value> = (current: Value, previous: Value) => void;

export interface StateTransaction {
  commit(): boolean;
  rollback(): boolean;
}

export interface StateStoreOptions {
  readonly onSubscriberError?: (error: unknown) => void;
}

export interface StateStore<State extends object> {
  getSnapshot(): Snapshot<State>;
  getInitialSnapshot(): Snapshot<State>;
  getConfirmedSnapshot(): Snapshot<State>;
  setState(update: StateUpdate<State>): void;
  beginTransaction(update: StateUpdate<State>): StateTransaction;
  batch<Result>(update: () => Result): Result;
  subscribe(listener: Listener<Snapshot<State>>): () => void;
  subscribeSelector<Selection>(
    selector: StateSelector<State, Selection>,
    listener: Listener<Selection>,
    equals?: Equality<Selection>,
  ): () => void;
}

type Fields = Readonly<Record<string, Data>>;
type FieldChanges = Iterable<readonly [string, Data | undefined]>;

function field(snapshot: Fields, key: string): Data | undefined {
  return Object.hasOwn(snapshot, key) ? snapshot[key] : undefined;
}

function patchSnapshot(previous: Fields, changes: FieldChanges): Fields {
  let next: Record<string, Data> | undefined;
  for (const [key, value] of changes) {
    if (Object.is(field(previous, key), value)) continue;
    next ??= { ...previous };
    if (value === undefined) delete next[key];
    else
      Object.defineProperty(next, key, {
        value,
        configurable: true,
        enumerable: true,
        writable: true,
      });
  }

  return next ? Object.freeze(next) : previous;
}

function sameFields(previous: Fields, current: Fields): boolean {
  if (previous === current) return true;
  const keys = Object.keys(previous);
  return (
    keys.length === Object.keys(current).length &&
    keys.every((key) => Object.is(field(previous, key), field(current, key)))
  );
}

export function createStateStore<State extends object>(
  initial: State,
  options: StateStoreOptions = {},
): StateStore<State> {
  type Subscription = {
    listener: Listener<Snapshot<State>>;
    snapshot: Fields;
  };
  type Notification = { current: Fields; subscriptions: Subscription[] };
  type PendingWrite = { transaction: symbol; value: Data };

  const copyEntries = createStateCopier();
  const initialSnapshot = Object.freeze(
    Object.fromEntries(copyEntries(initial)),
  );
  const pending = new Map<string, PendingWrite[]>();
  const subscribers = new Set<Subscription>();
  const notifications: Notification[] = [];
  let confirmed = initialSnapshot;
  let visible = initialSnapshot;
  let batching = false;
  let notifying = false;
  let preparing = false;

  // The generic state boundary is backed by copied, frozen plain data.
  function asSnapshot(snapshot: Fields): Snapshot<State> {
    return snapshot as Snapshot<State>;
  }

  function notify(): void {
    if (batching || subscribers.size === 0) return;
    notifications.push({ current: visible, subscriptions: [...subscribers] });
    if (notifying) return;

    notifying = true;
    try {
      for (const change of notifications) {
        for (const subscription of change.subscriptions) {
          const previous = subscription.snapshot;
          if (!subscribers.has(subscription) || previous === change.current)
            continue;
          subscription.snapshot = change.current;
          try {
            subscription.listener(
              asSnapshot(change.current),
              asSnapshot(previous),
            );
          } catch (error) {
            try {
              options.onSubscriberError?.(error);
            } catch {
              // An error reporter cannot interrupt notification delivery.
            }
          }
        }
      }
    } finally {
      notifications.length = 0;
      notifying = false;
    }
  }

  function assertWritable(): void {
    if (preparing)
      throw new Error("State update functions must not write to the store.");
  }

  function prepare(update: StateUpdate<State>): [string, Data][] {
    assertWritable();
    preparing = true;
    try {
      return copyEntries(
        typeof update === "function" ? update(asSnapshot(visible)) : update,
      );
    } finally {
      preparing = false;
    }
  }

  function publish(keys: Iterable<string>, committed: FieldChanges = []): void {
    const previous = visible;
    confirmed = patchSnapshot(confirmed, committed);
    const changes = Array.from(keys, (key) => {
      const latest = pending.get(key)?.at(-1);
      return [key, latest ? latest.value : field(confirmed, key)] as const;
    });
    visible = patchSnapshot(visible, changes);
    if (previous !== visible) notify();
  }

  function subscribe(listener: Listener<Snapshot<State>>): () => void {
    const subscription = { listener, snapshot: visible };
    subscribers.add(subscription);
    return () => {
      subscribers.delete(subscription);
    };
  }

  return {
    getSnapshot: () => asSnapshot(visible),
    getInitialSnapshot: () => asSnapshot(initialSnapshot),
    getConfirmedSnapshot: () => asSnapshot(confirmed),
    subscribe,

    subscribeSelector(selector, listener, equals = Object.is) {
      let selection = selector(asSnapshot(visible));
      return subscribe((snapshot) => {
        const next = selector(snapshot);
        if (equals(selection, next)) return;

        const previous = selection;
        selection = next;
        listener(next, previous);
      });
    },

    setState(update) {
      const changes = prepare(update);
      const keys = changes.map(([key]) => key);
      for (const key of keys) pending.delete(key);
      publish(keys, changes);
    },

    batch(update) {
      assertWritable();
      if (batching) return update();

      const previous = visible;
      const previousConfirmed = confirmed;
      batching = true;
      try {
        return update();
      } finally {
        batching = false;
        if (sameFields(previous, visible)) visible = previous;
        if (sameFields(previousConfirmed, confirmed))
          confirmed = previousConfirmed;
        // A subscriber added during the batch may have observed an intermediate snapshot.
        notify();
      }
    },

    beginTransaction(update) {
      const changes = prepare(update);
      const transaction = Symbol();
      const keys = changes.map(([key]) => key);
      for (const [key, value] of changes) {
        const writes = pending.get(key);
        if (writes) writes.push({ transaction, value });
        else pending.set(key, [{ transaction, value }]);
      }
      let open = true;
      publish(keys);

      function settle(commit: boolean): boolean {
        assertWritable();
        if (!open) return false;
        open = false;

        const committed: [string, Data][] = [];
        for (const key of keys) {
          const writes = pending.get(key);
          if (!writes) continue;
          const index = writes.findIndex(
            (write) => write.transaction === transaction,
          );
          const write = writes[index];
          if (!write) continue;

          if (commit) {
            committed.push([key, write.value]);
            writes.splice(0, index + 1);
          } else {
            writes.splice(index, 1);
          }
          if (writes.length === 0) pending.delete(key);
        }
        publish(keys, committed);
        return true;
      }

      return { commit: () => settle(true), rollback: () => settle(false) };
    },
  };
}

export function createSelector<State, Selection, Result>(
  select: StateSelector<State, Selection>,
  derive: (selection: Selection) => Result,
): StateSelector<State, Result> {
  let cached: { selection: Selection; result: Result } | undefined;
  return (snapshot) => {
    const selection = select(snapshot);
    if (!cached || !Object.is(cached.selection, selection)) {
      cached = { selection, result: derive(selection) };
    }
    return cached.result;
  };
}
