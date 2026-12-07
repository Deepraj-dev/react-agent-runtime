import { createAgentRuntime } from "@react-agent-runtime/core";
import {
  createDevToolsRecorder,
  exportRecording,
  importRecording,
  replayRecording,
} from "@react-agent-runtime/devtools";
import { attachOpenTelemetry } from "@react-agent-runtime/devtools/opentelemetry";
import { createToolGuardrails } from "@react-agent-runtime/guardrails";
import { createToolRegistry, defineTool } from "@react-agent-runtime/tools";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

describe("DevTools recording and replay", () => {
  it("omits invalid token counts and cost estimates derived from them", () => {
    const recorder = createDevToolsRecorder();
    recorder.recordUsage(
      { inputTokens: -10, outputTokens: 50, totalTokens: 40.5 },
      { pricing: { inputUsdPerMillion: 1, outputUsdPerMillion: 4 } },
    );
    expect(
      recorder.getSnapshot().entries.map(({ name, value }) => [name, value]),
    ).toEqual([["output-tokens", 50]]);
  });

  it("captures ordered, redacted runtime and approval events and replays without effects", async () => {
    let time = 0;
    const recorder = createDevToolsRecorder({ now: () => ++time });
    let proposalId;
    const { registryOptions, decide } = createToolGuardrails({
      authorize: () => true,
      canReview: (reviewer) => reviewer === "private-reviewer",
      onAudit(event) {
        recorder.recordAudit(event);
        if (event.type === "approval.requested") proposalId = event.approval.id;
      },
    });
    const execute = vi.fn(() => "secret-tool-result");
    const registry = createToolRegistry(
      {
        privateTool: defineTool({
          description: "private-description",
          input: z.object({ value: z.string() }),
          output: z.string(),
          effect: "state-changing",
          requiresApproval: true,
          execute,
        }),
      },
      registryOptions,
    );
    const runtime = createAgentRuntime({
      agents: {
        privateAgent: {
          run: ({ input, runId, signal }) =>
            registry.execute(
              "privateTool",
              { value: input },
              { runId, signal, actorId: "private-actor" },
            ),
        },
      },
    });
    const unsubscribe = runtime.subscribe(recorder.recordRun);
    const run = runtime.run("privateAgent", "private-input", {
      sessionId: "private-session",
    });
    await vi.waitFor(() => expect(proposalId).toBeDefined());
    recorder.recordPrompt(
      {
        inputTokens: 6,
        template: { version: 2, id: "private-template" },
        includedContextIds: ["private-context"],
        includedMemoryIds: ["private-memory"],
        prompt: "private-prompt",
      },
      run.runId,
    );
    recorder.recordRetrieval(
      [{ text: "private-passage" }],
      [{ quote: "private-quote" }],
      run.runId,
    );
    recorder.recordStateChange(
      { privateKey: "private-before" },
      { privateKey: "private-after" },
      run.runId,
    );
    recorder.recordUsage(
      { inputTokens: 100, outputTokens: 10, totalTokens: 110 },
      {
        runId: run.runId,
        pricing: { inputUsdPerMillion: 2, outputUsdPerMillion: 4 },
      },
    );
    expect(decide("private-reviewer", proposalId, "approved")).toBe(true);
    await expect(run.result).resolves.toMatchObject({
      status: "completed",
      output: "secret-tool-result",
    });
    unsubscribe();

    const original = recorder.getSnapshot();
    expect(recorder.getSnapshot()).toBe(original);
    const serialized = exportRecording(original);
    expect(serialized).not.toMatch(/private|secret-tool|\btool-1\b/);
    const recording = importRecording(serialized);
    expect(recording).toEqual(original);
    expect(recording.entries.every(Object.isFrozen)).toBe(true);
    const runId = recording.entries[0].runId;
    expect(
      recording.entries
        .filter((entry) => entry.kind === "tool" || entry.kind === "approval")
        .every((entry) => entry.runId === runId),
    ).toBe(true);
    expect(
      recording.entries.find((entry) => entry.name === "estimated-usd").value,
    ).toBeCloseTo(0.00024);
    expect(
      recording.entries.find((entry) => entry.name === "changed-fields").value,
    ).toBe(1);
    expect(replayRecording(recording, 2).runs[runId].status).toBe("running");
    expect(replayRecording(recording).runs[runId].status).toBe("completed");
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("caps recording, preserves notification order, and rejects malformed imports", () => {
    const recorder = createDevToolsRecorder({ now: () => 0, maxEntries: 2 });
    const seen = [];
    recorder.observe((entry) => {
      if (entry.index === 1) recorder.recordMetric("stream-characters", 2);
    });
    recorder.observe((entry) => seen.push(entry.index));
    recorder.recordMetric("stream-characters", 1);
    recorder.recordMetric("stream-characters", 3);
    expect(seen).toEqual([1, 2]);
    expect(recorder.isRecording()).toBe(false);
    const recording = recorder.getSnapshot();
    expect(recording.truncated).toBe(true);
    expect(recording.entries.map(({ value }) => value)).toEqual([1, 2]);

    const json = JSON.parse(exportRecording(recording));
    json.entries[1].index = 1;
    expect(() => importRecording(JSON.stringify(json))).toThrow(
      "Invalid DevTools recording",
    );
    json.entries[1].index = 2;
    json.entries[1].payload = "unapproved";
    expect(() => importRecording(JSON.stringify(json))).toThrow(
      "Invalid DevTools recording",
    );
    expect(() => replayRecording(recording, 3)).toThrow(
      "outside the recording",
    );
  });
});

describe("OpenTelemetry", () => {
  it("pairs run, tool, and workflow spans and closes incomplete work on stop", () => {
    const recorder = createDevToolsRecorder({ now: () => 0 });
    const spans = [];
    const tracer = {
      startSpan: vi.fn((name) => {
        const span = {
          name,
          addEvent: vi.fn(),
          setAttribute: vi.fn(),
          setStatus: vi.fn(),
          end: vi.fn(),
        };
        spans.push(span);
        return span;
      }),
    };
    const dispose = attachOpenTelemetry(recorder, tracer);
    const run = { runId: "private-run", agentId: "private-agent" };
    recorder.recordRun({ ...run, sequence: 1, type: "run.initializing" });
    recorder.recordRun({ ...run, sequence: 2, type: "run.running" });
    const tool = {
      runId: run.runId,
      executionId: "private-call",
      tool: "private-tool",
      effect: "read-only",
    };
    recorder.recordTool({ ...tool, type: "tool.started" });
    recorder.recordTool({
      ...tool,
      type: "tool.failed",
      code: "execution-failed",
      durationMs: 4,
    });
    for (const runId of ["one", "two"]) {
      recorder.recordWorkflow(
        {
          workflowId: "private-workflow",
          runId,
          type: "workflow.started",
          resumed: false,
        },
        run.runId,
      );
    }
    recorder.recordWorkflow(
      {
        workflowId: "private-workflow",
        runId: "one",
        type: "workflow.completed",
      },
      run.runId,
    );
    recorder.recordRun({ ...run, sequence: 3, type: "run.completed" });
    const [runtime, toolSpan, firstWorkflow, secondWorkflow] = spans;
    expect(spans.map(({ name }) => name)).toEqual([
      "agent_runtime.run",
      "agent_runtime.tool",
      "agent_runtime.workflow",
      "agent_runtime.workflow",
    ]);
    expect(toolSpan.setStatus).toHaveBeenCalledWith({ code: 2 });
    for (const span of [runtime, toolSpan, firstWorkflow])
      expect(span.end).toHaveBeenCalledTimes(1);
    expect(secondWorkflow.end).not.toHaveBeenCalled();
    recorder.stop();
    dispose();
    expect(secondWorkflow.setAttribute).toHaveBeenCalledWith(
      "agent_runtime.outcome",
      "recording-ended",
    );
    expect(secondWorkflow.end).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(tracer.startSpan.mock.calls)).not.toContain(
      "private",
    );
  });
});
