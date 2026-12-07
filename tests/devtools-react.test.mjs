// @vitest-environment jsdom
import {
  createDevToolsRecorder,
  exportRecording,
  importRecording,
} from "@react-agent-runtime/devtools";
import { DevToolsPanel } from "@react-agent-runtime/devtools/react";
import { act, fireEvent, render, within } from "@testing-library/react";
import { createElement } from "react";
import { expect, it } from "vitest";

it("switches between live, replayed, and imported run state", () => {
  const recorder = createDevToolsRecorder({ now: () => 0 });
  const view = render(createElement(DevToolsPanel, { recorder }));
  const panel = within(view.getByRole("region", { name: "Agent DevTools" }));
  const run = { runId: "local", agentId: "assistant" };
  try {
    expect(panel.getByText("No events at this position.")).toBeTruthy();
    act(() => {
      recorder.recordRun({ ...run, sequence: 1, type: "run.initializing" });
      recorder.recordRun({ ...run, sequence: 2, type: "run.running" });
      recorder.recordRun({ ...run, sequence: 3, type: "run.completed" });
    });
    expect(panel.getByText("r-1 · a-2 · completed")).toBeTruthy();
    fireEvent.change(panel.getByRole("slider", { name: "Replay position" }), {
      target: { value: "2" },
    });
    expect(panel.getByText("r-1 · a-2 · running")).toBeTruthy();
    fireEvent.click(panel.getByRole("button", { name: "Live" }));
    expect(panel.getByText("r-1 · a-2 · completed")).toBeTruthy();
    const recording = importRecording(exportRecording(recorder.getSnapshot()));
    view.rerender(createElement(DevToolsPanel, { recording }));
    expect(panel.queryByRole("button", { name: "Live" })).toBeNull();
    expect(panel.getByText("r-1 · a-2 · completed")).toBeTruthy();
  } finally {
    view.unmount();
  }
});

it("resets the run filter and replay position when opening another recording", () => {
  const first = createDevToolsRecorder({ now: () => 0 });
  const second = createDevToolsRecorder({ now: () => 0 });
  const firstRun = { runId: "first", agentId: "assistant" };
  const secondRun = { runId: "second", agentId: "assistant" };
  first.recordRun({ ...firstRun, sequence: 1, type: "run.initializing" });
  first.recordRun({ ...firstRun, sequence: 2, type: "run.running" });
  second.recordMetric("stream-characters", 1, "another run");
  second.recordRun({ ...secondRun, sequence: 1, type: "run.initializing" });
  second.recordRun({ ...secondRun, sequence: 2, type: "run.cancelled" });

  const view = render(
    createElement(DevToolsPanel, { recording: first.getSnapshot() }),
  );
  try {
    const panel = within(view.getByRole("region", { name: "Agent DevTools" }));
    fireEvent.change(panel.getByRole("combobox", { name: "Run" }), {
      target: { value: "r-1" },
    });
    fireEvent.change(panel.getByRole("slider", { name: "Replay position" }), {
      target: { value: "1" },
    });
    view.rerender(
      createElement(DevToolsPanel, { recording: second.getSnapshot() }),
    );
    expect(panel.getByRole("combobox", { name: "Run" }).value).toBe("");
    expect(panel.getByText("3 of 3")).toBeTruthy();
    expect(panel.getByText("r-2 · a-3 · cancelled")).toBeTruthy();
  } finally {
    view.unmount();
  }
});
