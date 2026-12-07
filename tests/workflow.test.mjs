/* global AbortController */
import { createAgentRuntime } from "@react-agent-runtime/core";
import {
  createAgentStep,
  createMemoryCheckpointStore,
  createParallelStep,
  createWorkflowRunner,
} from "@react-agent-runtime/workflow";
import { describe, expect, it, vi } from "vitest";

const complete = (state) => ({ type: "complete", state });

describe("workflow runner", () => {
  it("hands off between named agents, branches by result and traces only metadata", async () => {
    const runtime = createAgentRuntime({
      agents: {
        classify: {
          run: ({ input }) =>
            input.startsWith("urgent") ? "priority" : "normal",
        },
        draft: { run: ({ input }) => `Draft for ${input}` },
      },
    });
    const event = vi.fn();
    const normal = vi.fn(complete);
    const workflow = createWorkflowRunner(
      {
        id: "support",
        start: "classify",
        steps: {
          classify: createAgentStep({
            runtime,
            agent: "classify",
            input: (state) => state.request,
            next: (state, route) => ({ type: "next", step: route, state }),
          }),
          priority: createAgentStep({
            runtime,
            agent: "draft",
            input: (state) => state.request,
            next: (state, summary) => complete({ ...state, summary }),
          }),
          normal,
        },
      },
      { onEvent: event },
    );

    const result = await workflow.run("support-1", {
      request: "urgent private request",
    });

    expect(result).toMatchObject({
      status: "completed",
      completedSteps: 2,
      state: { summary: "Draft for urgent private request" },
    });
    expect(normal).not.toHaveBeenCalled();
    expect(event.mock.calls.map(([trace]) => trace.type)).toEqual([
      "workflow.started",
      "step.started",
      "step.completed",
      "step.started",
      "step.completed",
      "workflow.completed",
    ]);
    expect(JSON.stringify(event.mock.calls)).not.toContain("private request");
  });

  it("joins parallel results by task name regardless of completion order", async () => {
    let finishFirst;
    const finish = new Promise((resolve) => {
      finishFirst = resolve;
    });
    const second = vi.fn((state) => state.count * 2);
    const runner = createWorkflowRunner({
      id: "parallel",
      start: "combine",
      steps: {
        combine: createParallelStep(
          {
            first: (state) => {
              state.count = 100;
              return finish;
            },
            second,
          },
          (state, results) => complete({ count: state.count, results }),
        ),
      },
    });

    const running = runner.run("one", { count: 3 });
    await vi.waitFor(() => expect(second).toHaveBeenCalledOnce());
    finishFirst(7);
    await expect(running).resolves.toMatchObject({
      state: { count: 3, results: { first: 7, second: 6 } },
    });
  });

  it("cancels parallel siblings when one task fails", async () => {
    const cancelled = vi.fn();
    const failure = new Error("task failure");
    const runner = createWorkflowRunner({
      id: "fail-fast",
      start: "parallel",
      steps: {
        parallel: createParallelStep(
          {
            wait: (_state, context) =>
              new Promise((resolve) => {
                context.signal.addEventListener(
                  "abort",
                  () => {
                    cancelled();
                    resolve();
                  },
                  { once: true },
                );
              }),
            fail: () => {
              throw failure;
            },
          },
          complete,
        ),
      },
    });

    await expect(runner.run("run", {})).rejects.toBe(failure);
    expect(cancelled).toHaveBeenCalledOnce();
  });

  it("pauses, resumes through a new runner and uses input only on the resumed step", async () => {
    const store = createMemoryCheckpointStore();
    const definition = {
      id: "review",
      start: "draft",
      steps: {
        draft: (state) => ({ type: "pause", resumeAt: "review", state }),
        review: (state, context) => ({
          type: "next",
          step: "finish",
          state: { ...state, approved: context.resumeInput === true },
        }),
        finish: (state, context) =>
          complete({ ...state, finishInput: context.resumeInput ?? null }),
      },
    };

    const first = createWorkflowRunner(definition, { checkpoints: store });
    await expect(first.run("review-1", {})).resolves.toMatchObject({
      status: "paused",
      nextStep: "review",
      completedSteps: 1,
    });

    const next = createWorkflowRunner(definition, { checkpoints: store });
    await expect(
      next.resume("review-1", { resumeInput: true }),
    ).resolves.toMatchObject({
      status: "completed",
      completedSteps: 3,
      state: { approved: true, finishInput: null },
    });
    await expect(next.resume("review-1")).resolves.toMatchObject({
      completedSteps: 3,
    });
    await expect(next.run("review-1", {})).rejects.toMatchObject({
      code: "already-exists",
    });
  });

  it("recovers from the last saved step after a failure and detaches caller data", async () => {
    const failure = new Error("temporary step failure");
    const first = vi.fn((state) => ({
      type: "next",
      step: "finish",
      state: { value: state.value + 1 },
    }));
    const finish = vi
      .fn()
      .mockImplementationOnce(() => {
        throw failure;
      })
      .mockImplementationOnce(complete);
    const runner = createWorkflowRunner({
      id: "recover",
      start: "first",
      steps: { first, finish },
    });
    const input = { value: 3 };
    const result = runner.run("one", input);
    input.value = 50;

    await expect(result).rejects.toBe(failure);
    const checkpoint = await runner.inspect("one");
    expect(checkpoint).toMatchObject({
      status: "ready",
      nextStep: "finish",
      state: { value: 4 },
    });
    checkpoint.state.value = 99;
    await expect(runner.resume("one")).resolves.toMatchObject({
      status: "completed",
      state: { value: 4 },
    });
    expect(first).toHaveBeenCalledOnce();
  });

  it("halts cycles at the step budget and rejects transitions to unknown steps", async () => {
    const loop = vi.fn((state) => ({ type: "next", step: "loop", state }));
    const runner = createWorkflowRunner({
      id: "loop",
      start: "loop",
      steps: { loop },
      maxSteps: 3,
    });

    await expect(runner.run("one", {})).rejects.toMatchObject({
      code: "budget-exceeded",
    });
    await expect(runner.resume("one")).rejects.toMatchObject({
      code: "budget-exceeded",
    });
    expect(loop).toHaveBeenCalledTimes(3);

    const invalid = createWorkflowRunner({
      id: "invalid",
      start: "first",
      steps: { first: (state) => ({ type: "next", step: "missing", state }) },
    });
    await expect(invalid.run("one", {})).rejects.toMatchObject({
      code: "configuration",
    });
    await expect(invalid.inspect("one")).resolves.toMatchObject({
      completedSteps: 0,
    });
  });

  it("prevents concurrent work on the same run and ignores a cancelled step's late output", async () => {
    let finish;
    const pending = new Promise((resolve) => {
      finish = resolve;
    });
    const slow = vi.fn(() => pending);
    const controller = new AbortController();
    const runner = createWorkflowRunner({
      id: "slow-workflow",
      start: "slow",
      steps: { slow },
    });

    const active = runner.run("run", {}, { signal: controller.signal });
    const rejection = expect(active).rejects.toBe("stop");
    await vi.waitFor(() => expect(slow).toHaveBeenCalledOnce());
    await expect(runner.resume("run")).rejects.toMatchObject({ code: "busy" });
    controller.abort("stop");

    await rejection;
    finish(complete({ changed: true }));
    await Promise.resolve();
    await expect(runner.inspect("run")).resolves.toMatchObject({
      status: "ready",
      completedSteps: 0,
      state: {},
    });
  });
});
