import type {
  StateStore,
  StateTransaction,
  StateUpdate,
} from "@react-agent-runtime/state";

export interface StatelaneStore<State extends object> extends Pick<
  StateStore<State>,
  | "getSnapshot"
  | "getInitialSnapshot"
  | "getConfirmedSnapshot"
  | "batch"
  | "subscribe"
  | "subscribeSelector"
> {
  commit(update: StateUpdate<State>): void;
  beginOptimistic(update: StateUpdate<State>): {
    confirm(): boolean;
    rollback(): boolean;
  };
}

export function adaptStatelaneStore<State extends object>(
  store: StatelaneStore<State>,
): StateStore<State> {
  return {
    getSnapshot: () => store.getSnapshot(),
    getInitialSnapshot: () => store.getInitialSnapshot(),
    getConfirmedSnapshot: () => store.getConfirmedSnapshot(),
    setState: (update) => store.commit(update),
    batch: (update) => store.batch(update),
    subscribe: (listener) => store.subscribe(listener),
    subscribeSelector: (selector, listener, equals) =>
      store.subscribeSelector(selector, listener, equals),
    beginTransaction(update): StateTransaction {
      const edit = store.beginOptimistic(update);
      return {
        commit: () => edit.confirm(),
        rollback: () => edit.rollback(),
      };
    },
  };
}
