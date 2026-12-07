import type { AgentRuntime } from "@react-agent-runtime/core";
import { WorkflowError } from "./contracts.js";
import type {
  Awaitable,
  WorkflowContext,
  WorkflowDecision,
  WorkflowStep,
} from "./contracts.js";

export function createAgentStep<
  State,
  AgentId extends string,
  Input,
  Output,
>(options: {
  readonly runtime: AgentRuntime<AgentId, Input, Output>;
  readonly agent: AgentId;
  readonly input: (state: State, context: WorkflowContext) => Input;
  readonly next: (
    state: State,
    output: Output,
    context: WorkflowContext,
  ) => Awaitable<WorkflowDecision<State>>;
}): WorkflowStep<State> {
  return async (state, context) => {
    const run = options.runtime.run(
      options.agent,
      options.input(state, context),
      {
        sessionId: context.runId,
        signal: context.signal,
      },
    );
    const result = await run.result;
    context.signal.throwIfAborted();

    if (result.status === "completed")
      return options.next(state, result.output, context);
    if (result.status === "failed") throw result.error;
    throw new WorkflowError(
      "agent-cancelled",
      "Workflow agent cancelled before completing the step.",
    );
  };
}

type Task<State> = (
  state: State,
  context: WorkflowContext,
) => Awaitable<unknown>;
type Results<Tasks extends Readonly<Record<string, Task<never>>>> = {
  readonly [Key in keyof Tasks]: Awaited<ReturnType<Tasks[Key]>>;
};

export function createParallelStep<
  State,
  Tasks extends Readonly<Record<string, Task<State>>>,
>(
  tasks: Tasks,
  join: (
    state: State,
    results: Results<Tasks>,
    context: WorkflowContext,
  ) => Awaitable<WorkflowDecision<State>>,
): WorkflowStep<State> {
  const entries = Object.entries(tasks);

  return async (state, context) => {
    const controller = new AbortController();
    const signal = AbortSignal.any([context.signal, controller.signal]);
    const fork = Object.freeze({ ...context, signal });

    const results = await Promise.all(
      entries.map(async ([name, task]) => {
        signal.throwIfAborted();
        return [name, await task(structuredClone(state), fork)] as const;
      }),
    ).catch((error: unknown) => {
      controller.abort();
      throw error;
    });

    signal.throwIfAborted();
    // Each result is paired with the key of its corresponding task.
    return join(state, Object.fromEntries(results) as Results<Tasks>, context);
  };
}
