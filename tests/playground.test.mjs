// @vitest-environment jsdom

import { createDevToolsRecorder } from "@react-agent-runtime/devtools";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createElement } from "react";
import { afterEach, expect, it } from "vitest";
import { MultiAgentDemo } from "../apps/docs/app/playground/multi-agent-demo.tsx";
import {
  ComponentRegistryDemo,
  ToolRegistryDemo,
} from "../apps/docs/app/playground/registry-demos.tsx";
import {
  ApprovalDemo,
  KnowledgeDemo,
  StateDemo,
  StreamingDemo,
  WorkflowDemo,
} from "../apps/docs/app/playground/scenarios.tsx";

afterEach(cleanup);

function show(Component) {
  const recorder = createDevToolsRecorder();
  render(createElement(Component, { recorder }));
  return recorder;
}

function click(name) {
  fireEvent.click(screen.getByRole("button", { name, exact: true }));
}

it("requests human review before saving a playground draft", async () => {
  const recorder = show(ApprovalDemo);
  click("Request approval");
  const approve = await screen.findByRole("button", {
    name: "Approve",
    exact: true,
  });
  expect(screen.getByRole("status").textContent).toBe("Waiting for review…");
  fireEvent.click(approve);
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toBe(
      "Saved locally: Publish release notes",
    ),
  );
  expect(
    recorder
      .getSnapshot()
      .entries.some(
        (entry) => entry.kind === "approval" && entry.outcome === "approved",
      ),
  ).toBe(true);
});

it("runs a real mock stream and cancels it before another chunk is rendered", async () => {
  const recorder = show(StreamingDemo);
  click("Start stream");
  click("Cancel stream");
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toBe("Cancelled"),
  );
  expect(
    recorder
      .getSnapshot()
      .entries.some(
        (entry) => entry.kind === "run" && entry.event === "run.cancelled",
      ),
  ).toBe(true);
  expect(screen.getByText("Response will appear here.")).toBeTruthy();
});

it("selects a mock model from the themed dropdown with the keyboard", async () => {
  show(StreamingDemo);
  const dropdown = screen.getByRole("combobox", { name: "Mock model" });
  fireEvent.keyDown(dropdown, { key: "ArrowDown" });
  fireEvent.keyDown(dropdown, { key: "ArrowDown" });
  fireEvent.keyDown(dropdown, { key: "Escape" });
  expect(dropdown.textContent).toBe("Concise");
  fireEvent.keyDown(dropdown, { key: "End" });
  fireEvent.keyDown(dropdown, { key: "Enter" });
  expect(dropdown.textContent).toBe("Detailed");
  expect(dropdown.getAttribute("aria-expanded")).toBe("false");
  click("Start stream");
  expect(
    await screen.findByText(/Inspect the finished run in DevTools/),
  ).toBeTruthy();
});

it("retrieves a local excerpt and links the corresponding guide", async () => {
  show(KnowledgeDemo);
  click("Find passages");
  const result = await screen.findByRole("link", { name: "Streaming" });
  expect(result.getAttribute("href")).toBe("/docs/streaming");
  expect(screen.getByRole("status").textContent).toBe("1 matching excerpts");
});

it("retries the last workflow step after a simulated failure", async () => {
  const recorder = show(WorkflowDemo);
  click("Run workflow");
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toContain(
      "Checkpoint saved",
    ),
  );
  fireEvent.click(
    screen.getByRole("checkbox", { name: "Simulate a failure on resume" }),
  );
  click("Resume workflow");
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toContain("Workflow failed"),
  );
  click("Resume workflow");
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toBe("Workflow completed."),
  );
  const events = recorder
    .getSnapshot()
    .entries.map((entry) => ("event" in entry ? entry.event : ""));
  expect(events.filter((event) => event === "workflow.failed")).toHaveLength(1);
  expect(events.filter((event) => event === "workflow.completed")).toHaveLength(
    1,
  );
});

it("shows the confirmed snapshot when confirming leaves the visible value unchanged", () => {
  const recorder = show(StateDemo);
  click("Publish optimistically");
  expect(screen.getByRole("status").textContent).toBe(
    "Visible: Published · Saved: Draft",
  );
  click("Roll back");
  expect(screen.getByRole("status").textContent).toBe(
    "Visible: Draft · Saved: Draft",
  );
  click("Publish optimistically");
  click("Confirm");
  expect(screen.getByRole("status").textContent).toBe(
    "Visible: Published · Saved: Published",
  );
  expect(screen.getByRole("button", { name: "Confirm" }).disabled).toBe(true);
  expect(
    recorder
      .getSnapshot()
      .entries.some(
        (entry) => entry.kind === "transaction" && entry.event === "committed",
      ),
  ).toBe(true);
});

it("renders a registered component only with valid props", () => {
  show(ComponentRegistryDemo);
  expect(screen.getByRole("button", { name: "Render preview" }).disabled).toBe(
    true,
  );
  fireEvent.change(screen.getByLabelText("Component name"), {
    target: { value: "draftNotice" },
  });
  click("Register component");
  expect(screen.getByRole("status").textContent).toContain(
    "Registered draftNotice",
  );
  click("Render preview");
  expect(screen.getByText("Your draft is ready.")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Component props as JSON"), {
    target: { value: '{"message":"Invalid tone","tone":"invalid"}' },
  });
  click("Render preview");
  expect(screen.queryByText("Your draft is ready.")).toBeNull();
  expect(screen.getByRole("status").textContent).toContain("Props rejected");
});

it("records a schema rejection after running a registered tool", async () => {
  const recorder = show(ToolRegistryDemo);
  fireEvent.click(screen.getByRole("combobox", { name: "Tool handler" }));
  fireEvent.click(screen.getByRole("option", { name: "Count words" }));
  click("Register tool");
  click("Run registered tool");
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toBe("Result: 4"),
  );
  fireEvent.change(screen.getByLabelText("Tool input as JSON"), {
    target: { value: '{"text":42}' },
  });
  click("Run registered tool");
  await waitFor(() =>
    expect(
      recorder
        .getSnapshot()
        .entries.some(
          (entry) => entry.kind === "tool" && entry.event === "tool.failed",
        ),
    ).toBe(true),
  );
  expect(screen.getByRole("status").textContent).not.toBe("Result: 4");
});

it("hands a draft to a second agent and records both runs in the same session", async () => {
  const recorder = show(MultiAgentDemo);
  fireEvent.change(screen.getByLabelText("Task request"), {
    target: { value: "Review the release" },
  });
  fireEvent.click(screen.getByRole("combobox", { name: "Reviewer provider" }));
  fireEvent.click(screen.getByRole("option", { name: "Detailed review" }));
  click("Run both agents");
  expect(
    await screen.findByText("Draft task: Review the release"),
  ).toBeTruthy();
  expect(
    screen.getByText(/Confirm the owner, deadline, and acceptance criteria/),
  ).toBeTruthy();
  const completed = recorder
    .getSnapshot()
    .entries.filter(
      (entry) => entry.kind === "run" && entry.event === "run.completed",
    );
  expect(completed).toHaveLength(2);
  expect(completed[0].runId).not.toBe(completed[1].runId);
  expect(completed[0].sessionId).toBe(completed[1].sessionId);
});
