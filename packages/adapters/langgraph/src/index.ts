import type {
  WorkflowContext,
  WorkflowDecision,
  WorkflowStep,
} from "@react-agent-runtime/workflow";

export interface LangGraphInvocationOptions {
  readonly configurable: { readonly thread_id: string };
  readonly signal: AbortSignal;
  readonly recursionLimit?: number;
}

export interface CompiledLangGraph<Input, Output> {
  invoke(
    input: Input,
    options: LangGraphInvocationOptions,
  ): PromiseLike<Output>;
}

export interface LangGraphStepOptions<State, Input, Output> {
  readonly graph: CompiledLangGraph<Input, Output>;
  readonly input: (state: State, context: WorkflowContext) => Input;
  readonly next: (
    state: State,
    output: Output,
    context: WorkflowContext,
  ) => WorkflowDecision<State> | PromiseLike<WorkflowDecision<State>>;
  readonly recursionLimit?: number;
}

export function createLangGraphStep<State, Input, Output>({
  graph,
  input,
  next,
  recursionLimit,
}: LangGraphStepOptions<State, Input, Output>): WorkflowStep<State> {
  if (
    recursionLimit !== undefined &&
    (!Number.isSafeInteger(recursionLimit) || recursionLimit < 1)
  ) {
    throw new RangeError("recursionLimit must be a positive safe integer.");
  }

  return async (state, context) => {
    context.signal.throwIfAborted();
    const output = await graph.invoke(input(state, context), {
      configurable: {
        thread_id: JSON.stringify([
          context.workflowId,
          context.runId,
          context.stepId,
        ]),
      },
      signal: context.signal,
      ...(recursionLimit === undefined ? {} : { recursionLimit }),
    });
    context.signal.throwIfAborted();
    return next(state, output, context);
  };
}
