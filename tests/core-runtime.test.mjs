/* global AbortController */
import { createAgentRuntime, createMockAgent } from "@react-agent-runtime/core";
import { describe, expect, it, vi } from "vitest";

function recordEvents(runtime) {
  const events = [];
  runtime.subscribe((event) => {
    events.push(event);
  });
  return events;
}

describe("agent runtime", () => {
  it("discovers agents and emits ordered events without including result data", async () => {
    const runtime = createAgentRuntime({
      agents: { echo: createMockAgent("fixed response") },
    });
    const events = recordEvents(runtime);
    const run = runtime.run("echo", "private input", {
      sessionId: "session-1",
    });

    expect(runtime.listAgents()).toEqual(["echo"]);
    expect(run.status).toBe("initializing");
    await expect(run.result).resolves.toEqual({
      status: "completed",
      output: "fixed response",
    });
    expect(run.status).toBe("completed");
    expect(events).toEqual(
      ["initializing", "running", "completed"].map((status, index) => ({
        agentId: "echo",
        runId: run.runId,
        sessionId: "session-1",
        type: `run.${status}`,
        sequence: index + 1,
      })),
    );
  });

  it("wraps handler execution in configured middleware order", async () => {
    const order = [];
    const wrapping = (name) => async (context, next) => {
      order.push(`${name} before ${context.input}`);
      const output = await next();
      order.push(`${name} after`);
      return `${output}/${name}`;
    };
    const runtime = createAgentRuntime({
      agents: {
        echo: {
          run: ({ input }) => {
            order.push("agent");
            return input.toUpperCase();
          },
        },
      },
      middleware: [wrapping("outer"), wrapping("inner")],
    });

    await expect(runtime.run("echo", "hi").result).resolves.toEqual({
      status: "completed",
      output: "HI/inner/outer",
    });
    expect(order).toEqual([
      "outer before hi",
      "inner before hi",
      "agent",
      "inner after",
      "outer after",
    ]);
  });

  it("allows middleware to return a result without calling the handler", async () => {
    const handler = vi.fn();
    const runtime = createAgentRuntime({
      agents: { echo: { run: handler } },
      middleware: [() => "cached output"],
    });

    await expect(runtime.run("echo", null).result).resolves.toEqual({
      status: "completed",
      output: "cached output",
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it("rejects duplicate next calls without rerunning the handler", async () => {
    const agent = vi.fn(() => "ok");
    const runtime = createAgentRuntime({
      agents: { echo: { run: agent } },
      middleware: [
        async (_context, next) => {
          await next();
          return next();
        },
      ],
    });

    const result = await runtime.run("echo", null).result;
    expect(result).toEqual({ status: "failed", error: expect.any(Error) });
    expect(agent).toHaveBeenCalledTimes(1);
  });

  it("isolates listener errors and reports a handler failure exactly once", async () => {
    const failure = new Error("private detail");
    const runtime = createAgentRuntime({
      agents: {
        echo: {
          run: () => {
            throw failure;
          },
        },
      },
    });
    runtime.subscribe(() => {
      throw new Error("observer failure");
    });
    runtime.subscribe(async () => {
      throw new Error("async observer failure");
    });
    const events = recordEvents(runtime);
    const removed = vi.fn();
    const unsubscribe = runtime.subscribe(removed);
    unsubscribe();

    const run = runtime.run("echo", null);
    await expect(run.result).resolves.toEqual({
      status: "failed",
      error: failure,
    });
    run.cancel();
    expect(events.map(({ type }) => type)).toEqual([
      "run.initializing",
      "run.running",
      "run.failed",
    ]);
    expect(events.at(-1)).not.toHaveProperty("error");
    expect(removed).not.toHaveBeenCalled();
  });

  it("stops execution on immediate cancellation or a pre-aborted signal", async () => {
    const handler = vi.fn();
    const runtime = createAgentRuntime({ agents: { echo: { run: handler } } });
    const events = recordEvents(runtime);
    const first = runtime.run("echo", null);
    first.cancel();
    first.cancel();

    const controller = new AbortController();
    controller.abort();
    const second = runtime.run("echo", null, { signal: controller.signal });
    await expect(first.result).resolves.toEqual({
      status: "cancelled",
      reason: "requested",
    });
    await expect(second.result).resolves.toEqual({
      status: "cancelled",
      reason: "signal",
    });
    expect(handler).not.toHaveBeenCalled();
    expect(events.map(({ type, sequence }) => [type, sequence])).toEqual([
      ["run.initializing", 1],
      ["run.cancelled", 2],
      ["run.initializing", 1],
      ["run.cancelled", 2],
    ]);
  });

  it("delivers running before reentrant cancellation and isolates concurrent runs", async () => {
    const runtime = createAgentRuntime({
      agents: { echo: createMockAgent("ok") },
    });
    const first = runtime.run("echo", null);
    runtime.subscribe((event) => {
      if (event.runId === first.runId && event.type === "run.running")
        first.cancel();
    });
    const events = recordEvents(runtime);
    const second = runtime.run("echo", null);

    await expect(first.result).resolves.toEqual({
      status: "cancelled",
      reason: "requested",
    });
    await expect(second.result).resolves.toEqual({
      status: "completed",
      output: "ok",
    });
    expect(first.runId).not.toBe(second.runId);
    expect(
      events
        .filter(({ runId }) => runId === first.runId)
        .map(({ type }) => type),
    ).toEqual(["run.running", "run.cancelled"]);
  });

  it("times out a pending handler and ignores its late result", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      let finish;
      const pending = new Promise((resolve) => {
        finish = resolve;
      });
      const handler = vi.fn(() => pending);
      const runtime = createAgentRuntime({
        agents: { echo: { run: handler } },
      });
      const events = recordEvents(runtime);
      const handle = runtime.run("echo", null, { timeoutMs: 10 });
      await vi.advanceTimersByTimeAsync(10);

      await expect(handle.result).resolves.toEqual({
        status: "cancelled",
        reason: "timeout",
      });
      expect(handler.mock.calls[0][0].signal.aborted).toBe(true);
      finish("late output");
      await vi.advanceTimersByTimeAsync(0);
      expect(events.map(({ type }) => type)).toEqual([
        "run.initializing",
        "run.running",
        "run.cancelled",
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("cancels through the caller signal while middleware is pending", async () => {
    const handler = vi.fn();
    const controller = new AbortController();
    let release;
    const pending = new Promise((resolve) => {
      release = resolve;
    });
    const middleware = vi.fn(async (_context, next) => {
      await pending;
      return next();
    });
    const runtime = createAgentRuntime({
      agents: { echo: { run: handler } },
      middleware: [middleware],
    });
    const run = runtime.run("echo", null, { signal: controller.signal });

    await Promise.resolve();
    expect(middleware).toHaveBeenCalledOnce();
    controller.abort();
    release();
    await expect(run.result).resolves.toEqual({
      status: "cancelled",
      reason: "signal",
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it("rejects invalid configuration before emitting run events", () => {
    const runtime = createAgentRuntime({
      agents: { echo: createMockAgent("ok") },
    });
    const events = recordEvents(runtime);

    expect(() => runtime.run("toString", null)).toThrow(
      'Unknown agent "toString".',
    );
    expect(() => runtime.run("echo", null, { timeoutMs: 0 })).toThrow(
      RangeError,
    );
    expect(events).toEqual([]);
  });
});
