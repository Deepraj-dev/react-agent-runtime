import { ROOT_CONTEXT, SpanStatusCode, trace } from "@opentelemetry/api";
import type { Span, Tracer } from "@opentelemetry/api";
import type { DevToolsRecorder } from "./recorder.js";

export function attachOpenTelemetry(
  recorder: Pick<DevToolsRecorder, "observe" | "subscribe" | "isRecording">,
  tracer: Tracer = trace.getTracer("@react-agent-runtime/devtools"),
): () => void {
  const runs = new Map<string, Span>();
  const tools = new Map<string, Span>();
  const workflows = new Map<string, Span>();

  function close(
    spans: Map<string, Span>,
    id: string,
    outcome: string,
    failed: boolean,
  ): void {
    const span = spans.get(id);
    if (!span) return;
    spans.delete(id);
    try {
      span.setAttribute("agent_runtime.outcome", outcome);
      if (failed) span.setStatus({ code: SpanStatusCode.ERROR });
    } finally {
      span.end();
    }
  }

  function finishOpenSpans(): void {
    for (const spans of [tools, workflows, runs]) {
      for (const id of spans.keys()) {
        try {
          close(spans, id, "recording-ended", false);
        } catch {
          /* Isolate exporters. */
        }
      }
    }
  }

  const detach = recorder.observe((entry) => {
    const parent =
      entry.runId === undefined ? undefined : runs.get(entry.runId);
    const parentContext = parent
      ? trace.setSpan(ROOT_CONTEXT, parent)
      : ROOT_CONTEXT;
    switch (entry.kind) {
      case "run":
        if (entry.event === "run.initializing") {
          if (!runs.has(entry.runId))
            runs.set(
              entry.runId,
              tracer.startSpan("agent_runtime.run", {}, ROOT_CONTEXT),
            );
        } else if (entry.event === "run.running") parent?.addEvent(entry.event);
        else
          close(runs, entry.runId, entry.event, entry.event === "run.failed");
        break;
      case "tool":
        if (entry.event === "tool.started") {
          if (!tools.has(entry.executionId))
            tools.set(
              entry.executionId,
              tracer.startSpan(
                "agent_runtime.tool",
                {
                  attributes: { "agent_runtime.tool.effect": entry.effect },
                },
                parentContext,
              ),
            );
        } else if (entry.event === "tool.retrying") {
          tools.get(entry.executionId)?.addEvent(entry.event);
        } else {
          close(
            tools,
            entry.executionId,
            entry.event,
            entry.event === "tool.failed",
          );
        }
        break;
      case "workflow": {
        const key = entry.workflowRunId;
        if (entry.event === "workflow.started") {
          if (!workflows.has(key))
            workflows.set(
              key,
              tracer.startSpan("agent_runtime.workflow", {}, parentContext),
            );
        } else if (
          entry.event === "step.started" ||
          entry.event === "step.completed"
        ) {
          workflows.get(key)?.addEvent(entry.event);
        } else {
          close(workflows, key, entry.event, entry.event === "workflow.failed");
        }
        break;
      }
      case "approval":
        (tools.get(entry.executionId) ?? parent)?.addEvent(
          entry.event,
          entry.outcome ? { "agent_runtime.outcome": entry.outcome } : {},
        );
        break;
      case "metric":
        parent?.addEvent("agent_runtime.metric", {
          "agent_runtime.metric.name": entry.name,
          "agent_runtime.metric.value": entry.value,
        });
        break;
      case "transaction":
        parent?.addEvent(`transaction.${entry.event}`);
        break;
    }
  });
  const unsubscribe = recorder.subscribe(() => {
    if (!recorder.isRecording()) finishOpenSpans();
  });
  return () => {
    detach();
    unsubscribe();
    finishOpenSpans();
  };
}
