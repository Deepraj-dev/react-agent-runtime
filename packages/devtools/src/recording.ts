import { createRunStore } from "@react-agent-runtime/state";
import { z } from "zod";

export const MAX_ENTRIES = 10_000;

const alias = z.string().regex(/^[a-z]-[1-9][0-9]{0,7}$/);
const count = z.int().nonnegative();
const quantity = z.number().nonnegative();
const header = {
  index: count.positive(),
  atMs: quantity,
  runId: alias.optional(),
};

export const metricName = z.enum([
  "input-tokens",
  "output-tokens",
  "total-tokens",
  "estimated-usd",
  "prompt-tokens",
  "prompt-version",
  "context-items",
  "memory-items",
  "passages",
  "citations",
  "stream-characters",
  "changed-fields",
  "render-ms",
]);

const entry = z
  .discriminatedUnion("kind", [
    z.strictObject({
      ...header,
      kind: z.literal("run"),
      runId: alias,
      agentId: alias,
      sessionId: alias.optional(),
      sequence: count.positive(),
      event: z.enum([
        "run.initializing",
        "run.running",
        "run.completed",
        "run.failed",
        "run.cancelled",
      ]),
    }),
    z.strictObject({
      ...header,
      kind: z.literal("tool"),
      toolId: alias,
      executionId: alias,
      effect: z.enum(["read-only", "state-changing", "destructive"]),
      event: z.enum([
        "tool.started",
        "tool.retrying",
        "tool.completed",
        "tool.failed",
      ]),
      durationMs: quantity.optional(),
      nextAttempt: count.optional(),
      code: z
        .enum([
          "unknown-tool",
          "invalid-input",
          "invalid-output",
          "permission-denied",
          "approval-required",
          "cancelled",
          "timeout",
          "execution-failed",
        ])
        .optional(),
    }),
    z.strictObject({
      ...header,
      kind: z.literal("workflow"),
      workflowId: alias,
      workflowRunId: alias,
      runId: alias,
      event: z.enum([
        "workflow.started",
        "step.started",
        "step.completed",
        "workflow.paused",
        "workflow.completed",
        "workflow.failed",
        "workflow.cancelled",
      ]),
      stepId: alias.optional(),
      stepNumber: count.optional(),
      resumed: z.boolean().optional(),
    }),
    z.strictObject({
      ...header,
      kind: z.literal("approval"),
      approvalId: alias,
      executionId: alias,
      event: z.enum(["approval.requested", "approval.settled"]),
      outcome: z
        .enum([
          "approved",
          "rejected",
          "changes-requested",
          "expired",
          "cancelled",
        ])
        .optional(),
    }),
    z.strictObject({
      ...header,
      kind: z.literal("metric"),
      name: metricName,
      value: quantity,
    }),
    z.strictObject({
      ...header,
      kind: z.literal("transaction"),
      transactionId: alias,
      event: z.enum(["started", "committed", "rolled-back"]),
    }),
  ])
  .readonly();

export type TimelineEntry = z.output<typeof entry>;
export function parseTimelineEntry(value: unknown): TimelineEntry | undefined {
  const parsed = entry.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

export type DevToolsMetric = z.output<typeof metricName>;
export type Observation = TimelineEntry extends infer Entry
  ? Entry extends TimelineEntry
    ? Omit<Entry, "index" | "atMs">
    : never
  : never;

const recording = z
  .strictObject({
    version: z.literal(1),
    entries: z.array(entry).max(MAX_ENTRIES).readonly(),
    truncated: z.boolean(),
  })
  .superRefine(({ entries }, ctx) => {
    let previous = 0;
    for (const [index, item] of entries.entries()) {
      if (item.index !== index + 1 || item.atMs < previous) {
        ctx.addIssue({
          code: "custom",
          path: ["entries", index],
          message: "Invalid timeline order.",
        });
        return;
      }
      previous = item.atMs;
    }
  })
  .readonly();

export type DevToolsRecording = z.output<typeof recording>;

export function importRecording(text: string): DevToolsRecording {
  if (typeof text !== "string" || text.length > 4_000_000)
    throw new TypeError("Invalid DevTools recording.");
  try {
    return recording.parse(JSON.parse(text));
  } catch {
    throw new TypeError("Invalid DevTools recording.");
  }
}

export function exportRecording(value: DevToolsRecording): string {
  return JSON.stringify(recording.parse(value));
}

export function replayRecording(
  recording: DevToolsRecording,
  through = recording.entries.length,
) {
  if (
    !Number.isSafeInteger(through) ||
    through < 0 ||
    through > recording.entries.length
  )
    throw new RangeError("Replay position is outside the recording.");

  const store = createRunStore();
  for (const record of recording.entries.slice(0, through)) {
    if (record.kind !== "run") continue;
    const { event, runId, agentId, sessionId, sequence } = record;
    store.applyEvent({
      type: event,
      runId,
      agentId,
      ...(sessionId === undefined ? {} : { sessionId }),
      sequence,
    });
  }
  return store.getSnapshot();
}
