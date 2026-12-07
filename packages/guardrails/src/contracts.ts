import type {
  ToolEffect,
  ToolPolicy,
  ToolRegistryOptions,
  ToolTraceEvent,
} from "@react-agent-runtime/tools";

export type ReviewDecision = "approved" | "rejected" | "changes-requested";
export type ApprovalOutcome = ReviewDecision | "expired" | "cancelled";

export interface PendingApproval {
  readonly id: string;
  readonly actorId: string;
  readonly executionId: string;
  readonly runId?: string;
  readonly tool: string;
  readonly effect: ToolEffect;
  readonly openedAt: number;
  readonly expiresAt: number;
}

export interface ApprovalProposal extends PendingApproval {
  readonly input: unknown;
}

export type GuardrailAuditEvent =
  | {
      readonly type: "approval.requested";
      readonly at: number;
      readonly approval: PendingApproval;
    }
  | {
      readonly type: "approval.settled";
      readonly at: number;
      readonly approval: PendingApproval;
      readonly outcome: ApprovalOutcome;
      readonly reviewerId?: string;
    }
  | {
      readonly type: "tool.trace";
      readonly at: number;
      readonly trace: ToolTraceEvent;
    };

export interface ToolGuardrailsOptions {
  readonly authorize: ToolPolicy;
  readonly requiresApproval?: ToolPolicy;
  readonly canReview: (
    reviewerId: string,
    approval: PendingApproval,
  ) => boolean;
  readonly ttlMs?: number;
  readonly maxPending?: number;
  readonly maxAuditEntries?: number;
  readonly onAudit?: (event: GuardrailAuditEvent) => void | PromiseLike<void>;
}

export interface ToolGuardrails {
  readonly registryOptions: ToolRegistryOptions;
  listPending(reviewerId: string): readonly PendingApproval[];
  readProposal(
    reviewerId: string,
    approvalId: string,
  ): ApprovalProposal | undefined;
  decide(
    reviewerId: string,
    approvalId: string,
    decision: ReviewDecision,
  ): boolean;
  history(): readonly GuardrailAuditEvent[];
}
