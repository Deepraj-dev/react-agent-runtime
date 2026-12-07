import type { RunListener } from "@react-agent-runtime/core";
import type { GuardrailAuditEvent } from "@react-agent-runtime/guardrails";
import { estimateTextCostUsd } from "@react-agent-runtime/providers";
import type { TextPricing, TextUsage } from "@react-agent-runtime/providers";
import type { ToolTraceEvent } from "@react-agent-runtime/tools";
import type { WorkflowEvent } from "@react-agent-runtime/workflow";
import { MAX_ENTRIES, metricName, parseTimelineEntry } from "./recording.js";
import type {
  DevToolsMetric,
  DevToolsRecording,
  Observation,
  TimelineEntry,
} from "./recording.js";

function isTokenCount(value: number | undefined): value is number {
  return value !== undefined && Number.isSafeInteger(value) && value >= 0;
}

export interface DevToolsOptions {
  readonly maxEntries?: number;
  readonly now?: () => number;
}

export function createDevToolsRecorder({
  maxEntries = 2_000,
  now = () => performance.now(),
}: DevToolsOptions = {}) {
  if (
    !Number.isSafeInteger(maxEntries) ||
    maxEntries < 1 ||
    maxEntries > MAX_ENTRIES
  )
    throw new RangeError(
      `Recording capacity must be from 1 to ${MAX_ENTRIES}.`,
    );

  const ids = new Map<string, string>();
  const entries: TimelineEntry[] = [];
  const listeners = new Set<() => void>();
  const observers = new Set<(event: TimelineEntry) => void>();
  const notifications: (TimelineEntry | undefined)[] = [];
  const origin = now();
  let lastAt = 0;
  let truncated = false;
  let stopped = false;
  let cached: DevToolsRecording | undefined;
  let delivering = false;

  function notify(entry?: TimelineEntry): void {
    notifications.push(entry);
    if (delivering) return;
    delivering = true;
    try {
      for (const item of notifications) {
        if (item) {
          for (const observe of [...observers]) {
            try {
              observe(item);
            } catch {
              /* Observers are isolated from recording. */
            }
          }
        }
        for (const listen of [...listeners]) {
          try {
            listen();
          } catch {
            /* Subscribers are isolated from recording. */
          }
        }
      }
    } finally {
      notifications.length = 0;
      delivering = false;
    }
  }

  function alias(kind: string, value: string): string {
    const key = JSON.stringify([kind, value]);
    const previous = ids.get(key);
    if (previous) return previous;
    const id = `${kind}-${ids.size + 1}`;
    ids.set(key, id);
    return id;
  }

  function runRef(runId?: string) {
    return runId === undefined ? {} : { runId: alias("r", runId) };
  }

  function executionRef(
    executionId: string,
    runId: string | undefined,
    source: string,
  ) {
    return alias("e", JSON.stringify([source, runId, executionId]));
  }

  function append(observe: () => Observation): void {
    if (stopped) return;
    if (entries.length === maxEntries || ids.size >= maxEntries * 5) {
      stopped = true;
      truncated = true;
      ids.clear();
      cached = undefined;
      notify();
      return;
    }

    const elapsed = now() - origin;
    if (Number.isFinite(elapsed)) lastAt = Math.max(lastAt, elapsed);
    const entry = parseTimelineEntry({
      ...observe(),
      index: entries.length + 1,
      atMs: lastAt,
    });
    if (!entry) return;
    entries.push(entry);
    cached = undefined;
    notify(entry);
  }

  const recordRun: RunListener = ({
    type,
    runId,
    agentId,
    sessionId,
    sequence,
  }) =>
    append(() => ({
      kind: "run",
      event: type,
      runId: alias("r", runId),
      agentId: alias("a", agentId),
      ...(sessionId === undefined ? {} : { sessionId: alias("s", sessionId) }),
      sequence,
    }));

  function recordTool(trace: ToolTraceEvent, source = ""): void {
    append(() => ({
      kind: "tool",
      event: trace.type,
      ...runRef(trace.runId),
      toolId: alias("t", JSON.stringify([source, trace.tool])),
      executionId: executionRef(trace.executionId, trace.runId, source),
      effect: trace.effect,
      ...("durationMs" in trace ? { durationMs: trace.durationMs } : {}),
      ...(trace.type === "tool.retrying"
        ? { nextAttempt: trace.nextAttempt }
        : {}),
      ...(trace.type === "tool.failed" ? { code: trace.code } : {}),
    }));
  }

  function recordAudit(event: GuardrailAuditEvent, source = ""): void {
    if (event.type === "tool.trace") {
      recordTool(event.trace, source);
      return;
    }
    const { approval } = event;
    append(() => ({
      kind: "approval",
      event: event.type,
      ...runRef(approval.runId),
      approvalId: alias("p", approval.id),
      executionId: executionRef(approval.executionId, approval.runId, source),
      ...(event.type === "approval.settled" ? { outcome: event.outcome } : {}),
    }));
  }

  function recordWorkflow(event: WorkflowEvent, parentRunId?: string): void {
    append(() => {
      const workflowRunId = alias(
        "f",
        JSON.stringify([event.workflowId, event.runId]),
      );
      return {
        kind: "workflow",
        event: event.type,
        workflowId: alias("w", event.workflowId),
        workflowRunId,
        runId:
          parentRunId === undefined ? workflowRunId : alias("r", parentRunId),
        ...("stepId" in event
          ? {
              stepId: alias(
                "b",
                JSON.stringify([event.workflowId, event.stepId]),
              ),
              stepNumber: event.stepNumber,
            }
          : {}),
        ...(event.type === "workflow.started"
          ? { resumed: event.resumed }
          : {}),
      };
    });
  }

  function recordMetric(
    name: DevToolsMetric,
    value: number,
    runId?: string,
  ): void {
    if (
      !metricName.safeParse(name).success ||
      !Number.isFinite(value) ||
      value < 0
    )
      return;
    append(() => ({ kind: "metric", name, value, ...runRef(runId) }));
  }

  function recordUsage(
    usage: TextUsage,
    {
      runId,
      pricing,
    }: {
      readonly runId?: string;
      readonly pricing?: TextPricing;
    } = {},
  ): void {
    const { inputTokens, outputTokens, totalTokens } = usage;
    if (isTokenCount(inputTokens))
      recordMetric("input-tokens", inputTokens, runId);
    if (isTokenCount(outputTokens))
      recordMetric("output-tokens", outputTokens, runId);
    if (isTokenCount(totalTokens))
      recordMetric("total-tokens", totalTokens, runId);
    if (pricing && isTokenCount(inputTokens) && isTokenCount(outputTokens)) {
      const cost = estimateTextCostUsd(usage, pricing);
      if (cost !== undefined) recordMetric("estimated-usd", cost, runId);
    }
  }

  function recordTransaction(
    transactionId: string,
    event: "started" | "committed" | "rolled-back",
    runId?: string,
  ): void {
    append(() => ({
      kind: "transaction",
      event,
      transactionId: alias("x", JSON.stringify([runId, transactionId])),
      ...runRef(runId),
    }));
  }

  function recordPrompt(
    prompt: {
      readonly inputTokens: number;
      readonly template: { readonly version: number };
      readonly includedContextIds: readonly unknown[];
      readonly includedMemoryIds: readonly unknown[];
    },
    runId?: string,
  ): void {
    recordMetric("prompt-tokens", prompt.inputTokens, runId);
    recordMetric("prompt-version", prompt.template.version, runId);
    recordMetric("context-items", prompt.includedContextIds.length, runId);
    recordMetric("memory-items", prompt.includedMemoryIds.length, runId);
  }

  function recordRetrieval(
    passages: readonly unknown[],
    citations: readonly unknown[],
    runId?: string,
  ): void {
    recordMetric("passages", passages.length, runId);
    recordMetric("citations", citations.length, runId);
  }

  function recordStateChange(
    previous: object,
    current: object,
    runId?: string,
  ): void {
    const keys = new Set([...Object.keys(previous), ...Object.keys(current)]);
    let changed = 0;
    for (const key of keys) {
      const before = Object.getOwnPropertyDescriptor(previous, key);
      const after = Object.getOwnPropertyDescriptor(current, key);
      if (!before || !after || !Object.is(before.value, after.value)) changed++;
    }
    recordMetric("changed-fields", changed, runId);
  }

  return {
    recordRun,
    recordTool,
    recordAudit,
    recordWorkflow,
    recordMetric,
    recordUsage,
    recordTransaction,
    recordPrompt,
    recordRetrieval,
    recordStateChange,
    getSnapshot(): DevToolsRecording {
      return (cached ??= Object.freeze({
        version: 1,
        entries: Object.freeze([...entries]),
        truncated,
      }));
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    observe(listener: (event: TimelineEntry) => void): () => void {
      observers.add(listener);
      return () => {
        observers.delete(listener);
      };
    },
    isRecording: () => !stopped,
    stop(): void {
      if (stopped) return;
      stopped = true;
      ids.clear();
      notify();
    },
  };
}

export type DevToolsRecorder = ReturnType<typeof createDevToolsRecorder>;
