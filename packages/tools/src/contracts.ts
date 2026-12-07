export type ToolEffect = "read-only" | "state-changing" | "destructive";

export type ToolErrorCode =
  | "unknown-tool"
  | "invalid-input"
  | "invalid-output"
  | "permission-denied"
  | "approval-required"
  | "cancelled"
  | "timeout"
  | "execution-failed";

export class ToolError extends Error {
  override readonly name = "ToolError";

  constructor(
    readonly code: ToolErrorCode,
    message: string,
  ) {
    super(message);
  }
}

/** Handler signal for a transient error that can be retried by a read-only tool. */
export class RetryableToolError extends Error {
  override readonly name = "RetryableToolError";
}

export interface ToolInvocation {
  readonly actorId?: string;
  readonly runId?: string;
  readonly signal?: AbortSignal;
}

export interface ToolContext extends Omit<ToolInvocation, "signal"> {
  readonly executionId: string;
  readonly tool: string;
  readonly effect: ToolEffect;
  readonly signal: AbortSignal;
}

export interface ToolAuthorization extends ToolContext {
  readonly input: unknown;
}

export type ToolPolicy = (
  request: ToolAuthorization,
) => boolean | PromiseLike<boolean>;

export type ToolTraceEvent = {
  readonly executionId: string;
  readonly tool: string;
  readonly effect: ToolEffect;
  readonly runId?: string;
} & (
  | { readonly type: "tool.started" }
  | { readonly type: "tool.retrying"; readonly nextAttempt: number }
  | { readonly type: "tool.completed"; readonly durationMs: number }
  | {
      readonly type: "tool.failed";
      readonly code: ToolErrorCode;
      readonly durationMs: number;
    }
);

export interface ToolRegistryOptions {
  readonly authorize?: ToolPolicy;
  readonly requiresApproval?: ToolPolicy;
  readonly validateApproval?: ToolPolicy;
  readonly onTrace?: (event: ToolTraceEvent) => void | PromiseLike<void>;
}
