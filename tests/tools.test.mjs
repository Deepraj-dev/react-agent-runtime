/* global AbortController */
import {
  createToolRegistry,
  defineTool,
  RetryableToolError,
} from "@react-agent-runtime/tools";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

function counter(overrides = {}) {
  return defineTool({
    description: "Double a count",
    input: z.object({ count: z.number().int().nonnegative() }).strict(),
    output: z.object({ count: z.number() }),
    execute: ({ count }) => ({ count: count * 2 }),
    ...overrides,
  });
}

describe("tool registry", () => {
  it("discovers JSON schema and executes typed and untrusted calls", async () => {
    const tools = createToolRegistry({ counter: counter() });
    const [descriptor] = tools.listTools();

    expect(descriptor).toMatchObject({
      name: "counter",
      description: "Double a count",
      effect: "read-only",
      inputSchema: {
        type: "object",
        required: ["count"],
        properties: { count: { type: "integer" } },
      },
    });

    descriptor.inputSchema.type = "string";
    expect(tools.listTools()[0].inputSchema.type).toBe("object");
    await expect(tools.execute("counter", { count: 2 })).resolves.toEqual({
      count: 4,
    });
    await expect(
      tools.executeUnknown("counter", { count: 4 }),
    ).resolves.toEqual({ count: 8 });
    await expect(tools.executeUnknown("constructor", {})).rejects.toMatchObject(
      { code: "unknown-tool" },
    );
  });

  it("validates input and output and preserves schema transformations", async () => {
    const execute = vi.fn(({ count }) => ({ count }));
    const registry = createToolRegistry({
      convert: counter({
        input: z.object({ count: z.string().pipe(z.coerce.number()) }),
        output: z.object({ count: z.number() }).transform(({ count }) => count),
        execute,
      }),
      invalid: counter({ execute: () => ({ count: "bad" }) }),
    });

    await expect(
      registry.executeUnknown("convert", { count: 2 }),
    ).rejects.toMatchObject({ code: "invalid-input" });
    expect(execute).not.toHaveBeenCalled();
    await expect(registry.execute("convert", { count: "4" })).resolves.toBe(4);
    expect(execute).toHaveBeenCalledWith({ count: 4 }, expect.any(Object));
    await expect(
      registry.execute("invalid", { count: 2 }),
    ).rejects.toMatchObject({ code: "invalid-output" });
  });

  it("requires authorization for writes and validated approval for destructive tools", async () => {
    const execute = vi.fn(() => ({ count: 0 }));
    const tools = { remove: counter({ effect: "destructive", execute }) };
    const input = { count: 2 };

    await expect(
      createToolRegistry(tools).execute("remove", input),
    ).rejects.toMatchObject({ code: "permission-denied" });
    const authorize = vi.fn(
      ({ input, actorId }) => actorId === "operator" && input.count === 2,
    );
    const registry = createToolRegistry(tools, { authorize });
    await expect(
      registry.execute("remove", input, { actorId: "operator" }),
    ).rejects.toMatchObject({ code: "approval-required" });

    const validateApproval = vi.fn(
      ({ actorId, input }) => actorId === "operator" && input.count === 2,
    );
    const approved = createToolRegistry(tools, { authorize, validateApproval });
    await expect(
      approved.execute("remove", input, { actorId: "other" }),
    ).rejects.toMatchObject({ code: "permission-denied" });
    expect(validateApproval).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();

    await expect(
      approved.execute("remove", input, {
        actorId: "operator",
        runId: "run-1",
      }),
    ).resolves.toEqual({ count: 0 });
    expect(validateApproval).toHaveBeenCalledWith(
      expect.objectContaining({
        tool: "remove",
        effect: "destructive",
        input,
        actorId: "operator",
        runId: "run-1",
      }),
    );
    expect(execute).toHaveBeenCalledOnce();
  });

  it("isolates input from caller changes while approval is pending", async () => {
    let approve;
    const waiting = new Promise((resolve) => {
      approve = resolve;
    });
    const validateApproval = vi.fn(() => waiting);
    const registry = createToolRegistry(
      { counter: counter({ effect: "destructive" }) },
      { authorize: () => true, validateApproval },
    );
    const input = { count: 2 };
    const outcome = registry.execute("counter", input);

    await vi.waitFor(() => expect(validateApproval).toHaveBeenCalledOnce());
    input.count = 99;
    approve(true);
    await expect(outcome).resolves.toEqual({ count: 4 });
    expect(validateApproval.mock.calls[0][0].input.count).toBe(2);
  });

  it("cancels before executing if authorization is still pending", async () => {
    let release;
    const pending = new Promise((resolve) => {
      release = resolve;
    });
    const authorize = vi.fn(() => pending);
    const execute = vi.fn();
    const signal = new AbortController();
    const registry = createToolRegistry(
      {
        write: counter({ effect: "state-changing", execute }),
      },
      { authorize },
    );

    const result = registry.execute(
      "write",
      { count: 0 },
      { signal: signal.signal },
    );
    const rejected = expect(result).rejects.toMatchObject({
      code: "cancelled",
    });
    await vi.waitFor(() => expect(authorize).toHaveBeenCalledOnce());
    signal.abort("private reason");
    await rejected;
    release(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(execute).not.toHaveBeenCalled();
  });

  it("times out an active handler and ignores its late result", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      let complete;
      const pending = new Promise((resolve) => {
        complete = resolve;
      });
      const execute = vi.fn(() => pending);
      const trace = vi.fn();
      const registry = createToolRegistry(
        { read: counter({ execute, timeoutMs: 10 }) },
        { onTrace: trace },
      );

      const outcome = registry.execute("read", { count: 1 });
      const rejected = expect(outcome).rejects.toMatchObject({
        code: "timeout",
      });
      await vi.advanceTimersByTimeAsync(10);
      await rejected;
      expect(execute.mock.calls[0][1].signal.aborted).toBe(true);

      complete({ count: 2 });
      await vi.advanceTimersByTimeAsync(0);
      expect(trace.mock.calls.map(([event]) => event.type)).toEqual([
        "tool.started",
        "tool.failed",
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("lets a timeout interrupt repeated synchronous transient failures", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const execute = vi.fn(() => {
        throw new RetryableToolError("try again");
      });
      const registry = createToolRegistry({
        read: counter({ execute, maxRetries: 100, timeoutMs: 5 }),
      });
      const outcome = registry.execute("read", { count: 1 });
      const rejected = expect(outcome).rejects.toMatchObject({
        code: "timeout",
      });

      await vi.advanceTimersByTimeAsync(5);
      await rejected;
      expect(execute.mock.calls.length).toBeGreaterThan(1);
      expect(execute.mock.calls.length).toBeLessThan(101);
    } finally {
      vi.useRealTimers();
    }
  });

  it("retries only explicit transient read failures and traces without payloads", async () => {
    const execution = vi
      .fn()
      .mockRejectedValueOnce(new RetryableToolError("private diagnostic"))
      .mockResolvedValueOnce({ count: 8 });
    const trace = vi.fn(() => {
      throw new Error("observer");
    });
    const tools = createToolRegistry(
      {
        counter: counter({ execute: execution, maxRetries: 1 }),
      },
      { onTrace: trace },
    );

    await expect(
      tools.execute(
        "counter",
        { count: 4 },
        { runId: "run-1", actorId: "private actor" },
      ),
    ).resolves.toEqual({ count: 8 });
    expect(execution).toHaveBeenCalledTimes(2);
    expect(trace.mock.calls.map(([event]) => event.type)).toEqual([
      "tool.started",
      "tool.retrying",
      "tool.completed",
    ]);
    expect(trace.mock.calls[1][0]).toMatchObject({
      nextAttempt: 2,
      tool: "counter",
      runId: "run-1",
    });
    expect(
      trace.mock.calls.every(
        ([event]) => event.executionId === trace.mock.calls[0][0].executionId,
      ),
    ).toBe(true);
    expect(JSON.stringify(trace.mock.calls)).not.toContain(
      "private diagnostic",
    );
    expect(JSON.stringify(trace.mock.calls)).not.toContain("private actor");
    expect(() => counter({ effect: "state-changing", maxRetries: 1 })).toThrow(
      RangeError,
    );
  });
});
