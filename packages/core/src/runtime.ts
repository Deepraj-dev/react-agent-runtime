import type {
  AgentContext,
  AgentRun,
  AgentRuntime,
  CancellationReason,
  RunIdentity,
  RunOptions,
  RunResult,
  RunStatus,
  RuntimeOptions,
} from "./contracts.js";
import { createEventHub } from "./events.js";
import { executeAgent } from "./middleware.js";

const MAX_TIMEOUT_MS = 2_147_483_647;

export function createAgentRuntime<AgentId extends string, Input, Output>(
  options: RuntimeOptions<AgentId, Input, Output>,
): AgentRuntime<AgentId, Input, Output> {
  const { agents } = options;
  const registry = new Map(
    (Object.keys(agents) as AgentId[]).map((id) => [
      id,
      { run: agents[id].run },
    ]),
  );
  const middleware = [...(options.middleware ?? [])];
  const events = createEventHub();
  let nextRunId = 0;

  return {
    listAgents: () => [...registry.keys()],
    subscribe: events.subscribe,

    run(agentId, input, runOptions: RunOptions = {}): AgentRun<Output> {
      const agent = registry.get(agentId);
      if (!agent) throw new Error(`Unknown agent "${agentId}".`);

      const { sessionId, signal, timeoutMs } = runOptions;
      if (
        timeoutMs !== undefined &&
        (!Number.isInteger(timeoutMs) ||
          timeoutMs < 1 ||
          timeoutMs > MAX_TIMEOUT_MS)
      ) {
        throw new RangeError(
          `timeoutMs must be an integer from 1 to ${MAX_TIMEOUT_MS}.`,
        );
      }

      const identity: RunIdentity = {
        agentId,
        runId: `run-${++nextRunId}`,
        ...(sessionId === undefined ? {} : { sessionId }),
      };
      const controller = new AbortController();
      const context: AgentContext<Input> = Object.freeze({
        ...identity,
        input,
        signal: controller.signal,
      });

      let status: RunStatus = "initializing";
      let sequence = 0;
      let settled = false;
      let timeout: ReturnType<typeof setTimeout> | undefined;
      const { promise: result, resolve } = createResult<Output>();

      function emit() {
        events.publish(
          Object.freeze({
            ...identity,
            type: `run.${status}`,
            sequence: ++sequence,
          }),
        );
      }

      function finish(outcome: RunResult<Output>) {
        if (settled) return;

        settled = true;
        status = outcome.status;
        signal?.removeEventListener("abort", onAbort);
        if (timeout !== undefined) clearTimeout(timeout);
        if (outcome.status === "cancelled") controller.abort(outcome.reason);
        resolve(Object.freeze(outcome));
        emit();
      }

      function cancel(reason: CancellationReason) {
        finish({ status: "cancelled", reason });
      }

      function onAbort() {
        cancel("signal");
      }

      emit();

      if (signal?.aborted) {
        onAbort();
      } else {
        signal?.addEventListener("abort", onAbort, { once: true });
        if (timeoutMs !== undefined)
          timeout = setTimeout(() => cancel("timeout"), timeoutMs);

        queueMicrotask(async () => {
          if (settled) return;

          status = "running";
          emit();

          try {
            const output = await executeAgent(agent, middleware, context);
            finish({ status: "completed", output });
          } catch (error) {
            finish({ status: "failed", error });
          }
        });
      }

      return Object.freeze({
        ...identity,
        get status() {
          return status;
        },
        result,
        cancel: () => cancel("requested"),
      });
    },
  };
}

function createResult<Output>() {
  let resolve!: (result: RunResult<Output>) => void;
  const promise = new Promise<RunResult<Output>>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}
