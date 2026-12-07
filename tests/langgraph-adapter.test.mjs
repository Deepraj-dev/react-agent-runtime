/* global AbortController */
import { createLangGraphStep } from "@react-agent-runtime/langgraph";
import { createWorkflowRunner } from "@react-agent-runtime/workflow";
import { expect, it, vi } from "vitest";

it("passes a stable checkpoint thread ID, recursion limit and resume input to a compiled graph", async () => {
  const invoke = vi
    .fn()
    .mockResolvedValueOnce({ __interrupt__: [{ value: "review" }] })
    .mockResolvedValueOnce({ text: "draft approved" });
  const step = createLangGraphStep({
    graph: { invoke },
    input: (state, context) => context.resumeInput ?? state,
    next: (state, output) =>
      output.__interrupt__
        ? { type: "pause", resumeAt: "review", state }
        : { type: "complete", state: output },
    recursionLimit: 7,
  });
  const runner = createWorkflowRunner({
    id: "reviewer",
    start: "review",
    steps: { review: step },
  });

  await expect(runner.run("case-1", { text: "draft" })).resolves.toMatchObject({
    status: "paused",
  });
  const controller = new AbortController();
  const commandFixture = { resume: true };
  await expect(
    runner.resume("case-1", {
      signal: controller.signal,
      resumeInput: commandFixture,
    }),
  ).resolves.toMatchObject({
    status: "completed",
    state: { text: "draft approved" },
  });

  const [initial, resumed] = invoke.mock.calls;
  expect(initial[0]).toEqual({ text: "draft" });
  expect(resumed[0]).toBe(commandFixture);
  expect(resumed[1]).toEqual({ ...initial[1], signal: controller.signal });
  expect(resumed[1]).toMatchObject({
    configurable: { thread_id: '["reviewer","case-1","review"]' },
    recursionLimit: 7,
  });
});
