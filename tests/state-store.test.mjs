import { createAgentRuntime, createMockAgent } from "@react-agent-runtime/core";
import {
  createRunStore,
  createSelector,
  createStateStore,
  selectRun,
} from "@react-agent-runtime/state";
import { describe, expect, it, vi } from "vitest";

describe("state snapshots and subscriptions", () => {
  it("owns deeply immutable snapshots and shares unchanged branches", () => {
    const initial = { count: 0, nested: { labels: ["original"] } };
    const store = createStateStore(initial);
    const first = store.getSnapshot();
    initial.nested.labels.push("external");

    store.setState({ count: 1 });
    expect(store.getSnapshot().nested).toBe(first.nested);
    expect(store.getInitialSnapshot()).toBe(first);
    expect(first.nested.labels).toEqual(["original"]);
    expect(Object.isFrozen(first.nested.labels)).toBe(true);
    expect(Object.isFrozen(store.getSnapshot())).toBe(true);

    const current = store.getSnapshot();
    store.setState({ count: 1, nested: current.nested });
    expect(store.getSnapshot()).toBe(current);
  });

  it("notifies only changed selections and supports custom equality", () => {
    const store = createStateStore({ count: 0, label: "initial" });
    const listener = vi.fn();
    const unsubscribe = store.subscribeSelector(
      (state) => ({ count: state.count }),
      listener,
      (previous, current) => previous.count === current.count,
    );

    store.setState({ label: "updated" });
    store.setState((state) => ({ count: state.count + 1 }));
    unsubscribe();
    store.setState({ count: 2 });

    expect(listener).toHaveBeenCalledExactlyOnceWith(
      { count: 1 },
      { count: 0 },
    );
  });

  it("memoizes derived values until the input selection changes", () => {
    const store = createStateStore({ count: 1, label: "initial" });
    const derive = vi.fn((count) => [count * 2]);
    const selector = createSelector((state) => state.count, derive);
    const first = selector(store.getSnapshot());

    store.setState({ label: "updated" });
    expect(selector(store.getSnapshot())).toBe(first);
    store.setState({ count: 2 });
    expect(selector(store.getSnapshot())).toEqual([4]);
    expect(derive).toHaveBeenCalledTimes(2);
  });

  it("batches nested writes and suppresses a batch with no net visible change", () => {
    const store = createStateStore({ count: 0, label: "initial" });
    const listener = vi.fn();
    store.subscribe(listener);
    const original = store.getSnapshot();

    store.batch(() => {
      store.setState({ count: 1 });
      store.batch(() => store.setState({ count: 2, label: "changed" }));
      expect(store.getSnapshot().count).toBe(2);
      expect(listener).not.toHaveBeenCalled();
    });
    const current = store.getSnapshot();
    expect(listener).toHaveBeenCalledExactlyOnceWith(current, original);

    store.batch(() => {
      store.setState({ count: 3 });
      store.setState({ count: 2 });
    });
    expect(store.getSnapshot()).toBe(current);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("updates a selector that subscribed midway through a batch with no net change", () => {
    const store = createStateStore({ count: 0 });
    const existing = vi.fn();
    const added = vi.fn();
    store.subscribe(existing);

    store.batch(() => {
      store.setState({ count: 1 });
      store.subscribeSelector((state) => state.count, added);
      store.setState({ count: 0 });
    });

    expect(existing).not.toHaveBeenCalled();
    expect(added).toHaveBeenCalledExactlyOnceWith(0, 1);
    store.setState({ count: 1 });
    expect(added).toHaveBeenLastCalledWith(1, 0);
  });

  it("preserves notification order during reentrant writes and isolates subscriber failures", () => {
    const onSubscriberError = vi.fn();
    const failure = new Error("subscriber");
    const store = createStateStore({ count: 0 }, { onSubscriberError });
    const received = [];

    store.subscribe(({ count }) => {
      if (count === 1) store.setState({ count: 2 });
      throw failure;
    });
    store.subscribe(({ count }, previous) => {
      received.push([previous.count, count]);
    });
    store.setState({ count: 1 });

    expect(received).toEqual([
      [0, 1],
      [1, 2],
    ]);
    expect(onSubscriberError).toHaveBeenCalledTimes(2);
    expect(onSubscriberError).toHaveBeenCalledWith(failure);
  });

  it("rejects invalid patches atomically and prevents writes inside updater functions", () => {
    const store = createStateStore({ count: 0, label: null });
    const first = store.getSnapshot();
    const cycle = {};
    cycle.self = cycle;

    expect(() => store.setState({ count: 1, label: cycle })).toThrow(/cycles/);
    expect(() =>
      store.beginTransaction({ count: 2, label: new Date() }),
    ).toThrow(/plain state object/);
    expect(() =>
      store.setState(() => {
        store.setState({ count: 3 });
        return {};
      }),
    ).toThrow(/must not write/);
    expect(store.getSnapshot()).toBe(first);
    expect(store.getConfirmedSnapshot()).toBe(first);
  });
});

describe("optimistic transactions", () => {
  it("shows provisional data and restores the absence of an optional field on rollback", () => {
    const store = createStateStore({ count: 0 });
    const transaction = store.beginTransaction({ count: 1, optional: null });

    expect(store.getSnapshot()).toEqual({ count: 1, optional: null });
    expect(store.getConfirmedSnapshot()).toEqual({ count: 0 });
    expect(transaction.rollback()).toBe(true);
    expect(store.getSnapshot()).toEqual({ count: 0 });
    expect(transaction.commit()).toBe(false);
    expect(transaction.rollback()).toBe(false);
  });

  it("uses an older successful write as the fallback for a newer failure", () => {
    const store = createStateStore({ value: "initial" });
    const older = store.beginTransaction({ value: "older" });
    const newer = store.beginTransaction({ value: "newer" });

    older.commit();
    expect(store.getConfirmedSnapshot().value).toBe("older");
    expect(store.getSnapshot().value).toBe("newer");
    newer.rollback();
    expect(store.getSnapshot().value).toBe("older");
  });

  it("keeps newer confirmations and direct writes when older transactions settle late", () => {
    const store = createStateStore({ value: "initial", other: 0 });
    const older = store.beginTransaction({ value: "older", other: 1 });
    const newer = store.beginTransaction({ value: "newer" });

    newer.commit();
    store.setState({ other: 2 });
    older.commit();
    expect(store.getSnapshot()).toEqual({ value: "newer", other: 2 });
    expect(store.getConfirmedSnapshot()).toEqual({ value: "newer", other: 2 });
  });

  it("settles only the fields that still belong to a multi-field transaction", () => {
    const store = createStateStore({ value: "initial", other: 0 });
    const older = store.beginTransaction({ value: "older", other: 1 });
    const newer = store.beginTransaction({ value: "newer" });

    newer.commit();
    older.rollback();
    expect(store.getSnapshot()).toEqual({ value: "newer", other: 0 });
  });
});

describe("run state", () => {
  it("projects core events and keeps unaffected run selections stable", async () => {
    const runtime = createAgentRuntime({
      agents: { mock: createMockAgent("ok") },
    });
    const store = createRunStore();
    const unsubscribe = runtime.subscribe((event) => {
      store.applyEvent(event);
    });
    const first = runtime.run("mock", null, { sessionId: "session-1" });
    const observe = vi.fn();
    store.subscribeSelector((state) => selectRun(state, first.runId), observe);
    const second = runtime.run("mock", null);
    await Promise.all([first.result, second.result]);

    expect(observe.mock.calls.map(([snapshot]) => snapshot.status)).toEqual([
      "running",
      "completed",
    ]);
    expect(selectRun(store.getSnapshot(), first.runId)).toMatchObject({
      status: "completed",
      agentId: "mock",
      sessionId: "session-1",
      sequence: 3,
    });
    expect(selectRun(store.getSnapshot(), second.runId)?.sequence).toBe(3);
    unsubscribe();
  });

  it("rejects duplicates, gaps, invalid transitions and mismatched identities", () => {
    const store = createRunStore();
    const identity = { runId: "run-1", agentId: "mock" };
    const apply = (type, sequence, override) =>
      store.applyEvent({ ...identity, type, sequence, ...override });
    expect(apply("run.running", 2)).toBe(false);
    expect(apply("run.initializing", 1)).toBe(true);
    expect(apply("run.initializing", 1)).toBe(false);
    expect(apply("run.running", 3)).toBe(false);
    expect(apply("run.completed", 2)).toBe(false);
    expect(apply("run.running", 2, { agentId: "other" })).toBe(false);
    expect(apply("run.cancelled", 2)).toBe(true);
    const current = store.getSnapshot();
    expect(apply("run.running", 3)).toBe(false);
    expect(store.getSnapshot()).toBe(current);
    expect(selectRun(current, "constructor")).toBeUndefined();
  });
});
