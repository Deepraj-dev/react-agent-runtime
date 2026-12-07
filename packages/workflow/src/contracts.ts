export type Awaitable<T> = T | PromiseLike<T>;

export interface WorkflowContext {
  readonly workflowId: string;
  readonly runId: string;
  readonly stepId: string;
  readonly stepNumber: number;
  readonly signal: AbortSignal;
  readonly resumeInput?: unknown;
}

export type WorkflowDecision<State> =
  | { readonly type: "next"; readonly step: string; readonly state: State }
  | { readonly type: "pause"; readonly resumeAt: string; readonly state: State }
  | { readonly type: "complete"; readonly state: State };

export type WorkflowStep<State> = (
  state: State,
  context: WorkflowContext,
) => Awaitable<WorkflowDecision<State>>;

export interface WorkflowDefinition<State> {
  readonly id: string;
  readonly start: string;
  readonly steps: Readonly<Record<string, WorkflowStep<State>>>;
  readonly maxSteps?: number;
}

export interface WorkflowIdentity {
  readonly workflowId: string;
  readonly runId: string;
}

export type WorkflowCheckpoint<State> = WorkflowIdentity & {
  readonly completedSteps: number;
  readonly state: State;
} & (
    | { readonly status: "ready" | "paused"; readonly nextStep: string }
    | { readonly status: "completed" }
  );

export interface WorkflowCheckpointStore<State> {
  load(
    identity: WorkflowIdentity,
  ): Awaitable<WorkflowCheckpoint<State> | undefined>;
  save(checkpoint: WorkflowCheckpoint<State>): Awaitable<void>;
}

export type WorkflowEvent = WorkflowIdentity &
  (
    | { readonly type: "workflow.started"; readonly resumed: boolean }
    | {
        readonly type: "step.started" | "step.completed";
        readonly stepId: string;
        readonly stepNumber: number;
      }
    | {
        readonly type:
          | "workflow.paused"
          | "workflow.completed"
          | "workflow.failed"
          | "workflow.cancelled";
      }
  );

export type WorkflowErrorCode =
  | "configuration"
  | "already-exists"
  | "busy"
  | "not-found"
  | "invalid-checkpoint"
  | "budget-exceeded"
  | "agent-cancelled";

export class WorkflowError extends Error {
  override readonly name = "WorkflowError";

  constructor(
    readonly code: WorkflowErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export interface WorkflowRunOptions {
  readonly signal?: AbortSignal;
}

export interface WorkflowResumeOptions extends WorkflowRunOptions {
  readonly resumeInput?: unknown;
}

export interface WorkflowRunnerOptions<State> {
  readonly checkpoints?: WorkflowCheckpointStore<State>;
  readonly onEvent?: (event: WorkflowEvent) => Awaitable<void>;
}
