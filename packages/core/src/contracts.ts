type Awaitable<T> = T | PromiseLike<T>;

export interface RunIdentity {
  readonly runId: string;
  readonly agentId: string;
  readonly sessionId?: string;
}

export interface AgentContext<Input> extends RunIdentity {
  readonly input: Input;
  readonly signal: AbortSignal;
}

export interface AgentDefinition<Input, Output> {
  readonly run: (context: AgentContext<Input>) => Awaitable<Output>;
}

export type AgentMiddleware<Input, Output> = (
  context: AgentContext<Input>,
  next: () => Promise<Output>,
) => Awaitable<Output>;

export type CancellationReason = "requested" | "signal" | "timeout";

export type RunResult<Output> =
  | { readonly status: "completed"; readonly output: Output }
  | { readonly status: "failed"; readonly error: unknown }
  | { readonly status: "cancelled"; readonly reason: CancellationReason };

export type RunStatus =
  "initializing" | "running" | RunResult<unknown>["status"];

export interface RunEvent extends RunIdentity {
  readonly type: `run.${RunStatus}`;
  readonly sequence: number;
}

export type RunListener = (event: RunEvent) => Awaitable<void>;

export interface RunOptions {
  readonly sessionId?: string;
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
}

export interface AgentRun<Output> extends RunIdentity {
  readonly status: RunStatus;
  readonly result: Promise<RunResult<Output>>;
  cancel(): void;
}

export interface AgentRuntime<AgentId extends string, Input, Output> {
  listAgents(): readonly AgentId[];
  subscribe(listener: RunListener): () => void;
  run(agentId: AgentId, input: Input, options?: RunOptions): AgentRun<Output>;
}

export interface RuntimeOptions<AgentId extends string, Input, Output> {
  readonly agents: Readonly<Record<AgentId, AgentDefinition<Input, Output>>>;
  readonly middleware?: readonly AgentMiddleware<Input, Output>[];
}
