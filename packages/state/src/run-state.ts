import type {
  RunEvent,
  RunIdentity,
  RunStatus,
} from "@react-agent-runtime/core";
import { createStateStore } from "./store.js";
import type { StateStore, StateStoreOptions } from "./store.js";

export interface RunSnapshot extends RunIdentity {
  readonly status: RunStatus;
  readonly sequence: number;
}

export interface RunState {
  readonly runs: Readonly<Partial<Record<string, RunSnapshot>>>;
}

export interface RunStore extends Pick<
  StateStore<RunState>,
  "getSnapshot" | "getInitialSnapshot" | "subscribe" | "subscribeSelector"
> {
  applyEvent(event: RunEvent): boolean;
}

const statuses: Record<RunEvent["type"], RunStatus> = {
  "run.initializing": "initializing",
  "run.running": "running",
  "run.completed": "completed",
  "run.failed": "failed",
  "run.cancelled": "cancelled",
};

export function selectRun(
  state: RunState,
  runId: string,
): RunSnapshot | undefined {
  return Object.hasOwn(state.runs, runId) ? state.runs[runId] : undefined;
}

function canTransition(previous: RunStatus, next: RunStatus): boolean {
  if (previous === "initializing")
    return next === "running" || next === "cancelled";
  if (previous === "running")
    return next === "completed" || next === "failed" || next === "cancelled";
  return false;
}

export function createRunStore(options?: StateStoreOptions): RunStore {
  const store = createStateStore<RunState>({ runs: {} }, options);

  return {
    getSnapshot: store.getSnapshot,
    getInitialSnapshot: store.getInitialSnapshot,
    subscribe: store.subscribe,
    subscribeSelector: store.subscribeSelector,

    applyEvent(event) {
      const { runId, agentId, sessionId, sequence, type } = event;
      const status = statuses[type];
      const state = store.getSnapshot();
      const previous = selectRun(state, runId);

      if (!previous) {
        if (sequence !== 1 || status !== "initializing") return false;
      } else if (
        sequence !== previous.sequence + 1 ||
        agentId !== previous.agentId ||
        sessionId !== previous.sessionId ||
        !canTransition(previous.status, status)
      ) {
        return false;
      }

      const run: RunSnapshot = {
        runId,
        agentId,
        ...(sessionId === undefined ? {} : { sessionId }),
        status,
        sequence,
      };
      store.setState({ runs: { ...state.runs, [runId]: run } });
      return true;
    },
  };
}
