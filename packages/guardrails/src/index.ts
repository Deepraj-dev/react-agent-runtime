import type {
  ToolAuthorization,
  ToolPolicy,
  ToolTraceEvent,
} from "@react-agent-runtime/tools";
import type {
  ApprovalOutcome,
  GuardrailAuditEvent,
  PendingApproval,
  ToolGuardrails,
  ToolGuardrailsOptions,
} from "./contracts.js";

export type {
  ApprovalOutcome,
  ApprovalProposal,
  GuardrailAuditEvent,
  PendingApproval,
  ReviewDecision,
  ToolGuardrails,
  ToolGuardrailsOptions,
} from "./contracts.js";

type Pending = {
  readonly approval: PendingApproval;
  readonly input: unknown;
  readonly signal: AbortSignal;
  settle(outcome: ApprovalOutcome, reviewerId?: string): void;
};

function copyAuthorization(request: ToolAuthorization): ToolAuthorization {
  const input: unknown = structuredClone(request.input);
  // Structured cloning preserves shared backing memory, including through views.
  const visited = new Set<object>();
  const inspect = [input];
  while (inspect.length) {
    const value = inspect.pop();
    if (!value || typeof value !== "object" || visited.has(value)) continue;
    visited.add(value);

    if (
      (typeof SharedArrayBuffer !== "undefined" &&
        value instanceof SharedArrayBuffer) ||
      (typeof WebAssembly !== "undefined" &&
        value instanceof WebAssembly.Memory)
    ) {
      throw new TypeError("Guarded tool inputs cannot contain shared memory.");
    }
    if (ArrayBuffer.isView(value)) {
      inspect.push(value.buffer);
    } else if (value instanceof Map) {
      for (const [key, item] of value) inspect.push(key, item);
    } else if (value instanceof Set) {
      for (const item of value) inspect.push(item);
    } else {
      for (const item of Object.values(value)) inspect.push(item);
    }
  }
  return Object.freeze({ ...request, input });
}

export function createToolGuardrails({
  authorize,
  requiresApproval,
  canReview,
  ttlMs = 60_000,
  maxPending = 100,
  maxAuditEntries = 500,
  onAudit,
}: ToolGuardrailsOptions): ToolGuardrails {
  for (const [name, value] of Object.entries({
    ttlMs,
    maxPending,
    maxAuditEntries,
  })) {
    if (!Number.isSafeInteger(value) || value < 1 || value > 2_147_483_647)
      throw new RangeError(`${name} must be an integer from 1 to 2147483647.`);
  }
  if (typeof authorize !== "function" || typeof canReview !== "function")
    throw new TypeError(
      "Tool authorization and reviewer policies are required.",
    );

  const pending = new Map<string, Pending>();
  const audit: GuardrailAuditEvent[] = [];
  const authorizeCall: ToolPolicy = (request) =>
    authorize(copyAuthorization(request));

  function record(event: GuardrailAuditEvent): void {
    Object.freeze(event);
    audit.push(event);
    if (audit.length > maxAuditEntries) audit.shift();
    try {
      void Promise.resolve(onAudit?.(event)).catch(() => {});
    } catch {
      // Audit observers cannot grant access or change a settled decision.
    }
  }

  function active(entry: Pending): boolean {
    if (pending.get(entry.approval.id) !== entry) return false;
    if (entry.signal.aborted) entry.settle("cancelled");
    else if (Date.now() >= entry.approval.expiresAt) entry.settle("expired");
    else return true;
    return false;
  }

  function authorizedReviewer(reviewerId: string, entry: Pending): boolean {
    if (typeof reviewerId !== "string" || !reviewerId.trim() || !active(entry))
      return false;
    try {
      return canReview(reviewerId, entry.approval) === true && active(entry);
    } catch {
      return false;
    }
  }

  function requestApproval(request: ToolAuthorization): Promise<boolean> {
    const { actorId, executionId, runId, tool, effect, signal, input } =
      request;
    if (signal.aborted || typeof actorId !== "string" || !actorId.trim())
      return Promise.resolve(false);

    if (pending.size >= maxPending) {
      for (const entry of pending.values()) active(entry);
      if (signal.aborted || pending.size >= maxPending)
        return Promise.resolve(false);
    }

    const openedAt = Date.now();
    const approval: PendingApproval = Object.freeze({
      id: crypto.randomUUID(),
      actorId,
      executionId,
      ...(runId === undefined ? {} : { runId }),
      tool,
      effect,
      openedAt,
      expiresAt: openedAt + ttlMs,
    });

    return new Promise<boolean>((resolve) => {
      const entry: Pending = { approval, input, signal, settle };
      const expire = setTimeout(() => settle("expired"), ttlMs);
      const cancel = () => settle("cancelled");
      function settle(outcome: ApprovalOutcome, reviewerId?: string) {
        if (!pending.delete(approval.id)) return;
        clearTimeout(expire);
        signal.removeEventListener("abort", cancel);
        record({
          type: "approval.settled",
          at: Date.now(),
          approval,
          outcome,
          ...(reviewerId === undefined ? {} : { reviewerId }),
        });
        resolve(outcome === "approved");
      }
      pending.set(approval.id, entry);
      signal.addEventListener("abort", cancel, { once: true });
      record({ type: "approval.requested", at: openedAt, approval });
    });
  }

  return {
    registryOptions: Object.freeze({
      authorize: authorizeCall,
      ...(requiresApproval === undefined
        ? {}
        : {
            requiresApproval: (request: ToolAuthorization) =>
              requiresApproval(copyAuthorization(request)),
          }),
      async validateApproval(request: ToolAuthorization) {
        if (
          !(await requestApproval(copyAuthorization(request))) ||
          request.signal.aborted
        )
          return false;
        // Host permissions may change while the tool is waiting for a reviewer.
        return (await authorizeCall(request)) === true;
      },
      onTrace(trace: ToolTraceEvent) {
        record({ type: "tool.trace", at: Date.now(), trace });
      },
    }),
    listPending(reviewerId) {
      return Object.freeze(
        [...pending.values()]
          .filter((entry) => authorizedReviewer(reviewerId, entry))
          .map(({ approval }) => approval),
      );
    },
    readProposal(reviewerId, approvalId) {
      const entry = pending.get(approvalId);
      return entry && authorizedReviewer(reviewerId, entry)
        ? Object.freeze({
            ...entry.approval,
            input: structuredClone(entry.input),
          })
        : undefined;
    },
    decide(reviewerId, approvalId, decision) {
      if (
        decision !== "approved" &&
        decision !== "rejected" &&
        decision !== "changes-requested"
      )
        return false;
      const entry = pending.get(approvalId);
      if (!entry || !authorizedReviewer(reviewerId, entry)) return false;
      entry.settle(decision, reviewerId);
      return true;
    },
    history() {
      return Object.freeze([...audit]);
    },
  };
}
