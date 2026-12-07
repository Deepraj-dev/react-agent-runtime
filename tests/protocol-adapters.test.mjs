import { createRequire } from "node:module";
import { adaptA2aClient, connectA2aCard } from "@react-agent-runtime/a2a";
import {
  decodeAgUiEvent,
  decodeAgUiInput,
  readAgUiRun,
} from "@react-agent-runtime/ag-ui";
import { createAgentRuntime } from "@react-agent-runtime/core";
import { connectMcp } from "@react-agent-runtime/mcp";
import { createRunStore, selectRun } from "@react-agent-runtime/state";
import { createToolRegistry } from "@react-agent-runtime/tools";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

const fromMcp = createRequire(import.meta.resolve("@react-agent-runtime/mcp"));
const fromA2a = createRequire(import.meta.resolve("@react-agent-runtime/a2a"));
const { Client: McpClient } = await import(
  fromMcp.resolve("@modelcontextprotocol/client")
);
const { Client: A2aClient } = await import(
  fromA2a.resolve("@a2a-js/sdk/client")
);

function mcpTransport() {
  return {
    sent: [],
    async start() {},
    async close() {
      this.onclose?.();
    },
    async send(message) {
      this.sent.push(message);
      if (!Object.hasOwn(message, "id")) return;
      const result = {
        initialize: {
          protocolVersion: message.params?.protocolVersion,
          capabilities: { tools: {}, resources: {}, prompts: {} },
          serverInfo: { name: "fixture", version: "1" },
        },
        "tools/list": {
          tools: ["summarize", "hidden"].map((name) => ({
            name,
            inputSchema: { type: "object" },
          })),
        },
        "resources/list": {
          resources: ["guide", "hidden"].map((name) => ({
            name,
            uri: `fixture://${name}`,
          })),
        },
        "prompts/list": { prompts: [{ name: "style" }, { name: "hidden" }] },
        "resources/read": {
          contents: [{ uri: "fixture://guide", text: "Guide" }],
        },
        "prompts/get": {
          messages: [
            { role: "user", content: { type: "text", text: "Style guide" } },
          ],
        },
        "tools/call": {
          content: [
            { type: "text", text: message.params?.arguments?.text ?? "" },
          ],
        },
      }[message.method];
      this.onmessage?.({ jsonrpc: "2.0", id: message.id, result });
    },
  };
}

describe("MCP adapter", () => {
  it.each([false, true])(
    "keeps tools and close operations bound to their original connection with transport reuse %s",
    async (reuseTransport) => {
      const client = new McpClient({ name: "test", version: "1" });
      const firstTransport = mcpTransport();
      const transport = reuseTransport ? firstTransport : mcpTransport();
      const original = await connectMcp(client, firstTransport, {
        tools: ["summarize"],
      });
      const registry = createToolRegistry({
        summarize: original.defineTool("summarize", {
          description: "Summarize a local note",
          effect: "read-only",
          input: z.object({ text: z.string() }),
          output: z.string(),
          mapResult: (result) => result.content[0].text,
        }),
      });
      if (reuseTransport) await firstTransport.close();
      else await original.close();
      const replacement = await connectMcp(client, transport, {
        tools: ["summarize"],
      });

      try {
        await expect(
          registry.execute("summarize", { text: "old connection" }),
        ).rejects.toMatchObject({ code: "execution-failed" });
        expect(
          transport.sent.some(({ method }) => method === "tools/call"),
        ).toBe(false);
        await original.close();
        await expect(replacement.listTools()).resolves.toMatchObject({
          tools: [{ name: "summarize" }],
        });
      } finally {
        await replacement.close();
      }
    },
  );

  it("negotiates with the official client and gates reads and tool calls", async () => {
    const transport = mcpTransport();
    const client = new McpClient({ name: "test", version: "1" });
    const connection = await connectMcp(client, transport, {
      tools: ["summarize"],
      resources: ["fixture://guide"],
      prompts: ["style"],
    });
    try {
      expect(connection.capabilities()).toMatchObject({ tools: {} });
      expect(
        (await connection.listTools()).tools.map(({ name }) => name),
      ).toEqual(["summarize"]);
      expect(
        (await connection.listResources()).resources.map(({ uri }) => uri),
      ).toEqual(["fixture://guide"]);
      expect(
        (await connection.listPrompts()).prompts.map(({ name }) => name),
      ).toEqual(["style"]);
      await expect(
        connection.readResource({ uri: "fixture://guide" }),
      ).resolves.toMatchObject({ contents: [{ text: "Guide" }] });
      await expect(
        connection.getPrompt({ name: "style" }),
      ).resolves.toMatchObject({
        messages: [{ content: { text: "Style guide" } }],
      });
      await expect(
        connection.readResource({ uri: "fixture://hidden" }),
      ).rejects.toMatchObject({ code: "permission-denied" });
      await expect(
        connection.getPrompt({ name: "hidden" }),
      ).rejects.toMatchObject({ code: "permission-denied" });
      expect(() => connection.defineTool("hidden", {})).toThrow("not allowed");
      const tools = {
        summarize: connection.defineTool("summarize", {
          description: "Summarize a local note",
          input: z.object({ text: z.string() }),
          output: z.string(),
          effect: "state-changing",
          requiresApproval: true,
          mapResult: (result) => result.content[0].text,
        }),
      };
      const denied = createToolRegistry(tools, { authorize: () => false });
      await expect(
        denied.execute("summarize", { text: "guide" }),
      ).rejects.toMatchObject({ code: "permission-denied" });
      const unapproved = createToolRegistry(tools, { authorize: () => true });
      await expect(
        unapproved.execute("summarize", { text: "guide" }),
      ).rejects.toMatchObject({ code: "approval-required" });
      expect(
        transport.sent.filter(({ method }) => method === "tools/call"),
      ).toHaveLength(0);
      const approved = createToolRegistry(tools, {
        authorize: () => true,
        validateApproval: () => true,
      });
      await expect(
        approved.execute("summarize", { text: "guide" }),
      ).resolves.toBe("guide");
      expect(
        transport.sent.filter(({ method }) => method === "tools/call"),
      ).toHaveLength(1);
    } finally {
      await connection.close();
    }
  });
});

async function* fromEvents(...events) {
  yield* events;
}
const identity = { agentId: "assistant", threadId: "thread", runId: "run" };
const start = { type: "RUN_STARTED", runId: "run", threadId: "thread" };
const finish = { type: "RUN_FINISHED", runId: "run", threadId: "thread" };

async function collect(source) {
  const frames = [];
  for await (const frame of source) frames.push(frame);
  return frames;
}

describe("AG-UI adapter", () => {
  it("projects lifecycle and state while forwarding native text and tool events", async () => {
    const store = createRunStore();
    const frames = await collect(
      readAgUiRun(
        fromEvents(
          start,
          { type: "STATE_SNAPSHOT", snapshot: { count: 0 } },
          {
            type: "STATE_SNAPSHOT",
            subagentRunId: "sub",
            snapshot: { count: 100 },
          },
          {
            type: "STATE_DELTA",
            delta: [{ op: "replace", path: "/count", value: 1 }],
          },
          { type: "TEXT_MESSAGE_START", messageId: "msg", role: "assistant" },
          { type: "TEXT_MESSAGE_CONTENT", messageId: "msg", delta: "Hello" },
          { type: "TEXT_MESSAGE_END", messageId: "msg" },
          {
            type: "TOOL_CALL_START",
            toolCallId: "tool",
            toolCallName: "lookup",
          },
          { type: "TOOL_CALL_ARGS", toolCallId: "tool", delta: "{}" },
          { type: "TOOL_CALL_END", toolCallId: "tool" },
          finish,
        ),
        { ...identity, store },
      ),
    );
    expect(frames[1].state).toEqual({ count: 0 });
    expect(frames[2].state).toEqual({ count: 0 });
    expect(frames[5].event).toMatchObject({ delta: "Hello" });
    expect(frames[8].event).toMatchObject({ toolCallId: "tool", delta: "{}" });
    expect(frames.at(-1)).toMatchObject({
      state: { count: 1 },
      terminal: true,
    });
    expect(selectRun(store.getSnapshot(), "run")).toMatchObject({
      status: "completed",
      sequence: 3,
    });
  });

  it("preserves the native interrupt and rejects mismatched, malformed, or truncated streams", async () => {
    const store = createRunStore();
    const interrupted = await collect(
      readAgUiRun(
        fromEvents(start, {
          ...finish,
          outcome: {
            type: "interrupt",
            interrupts: [{ id: "approval", reason: "approval" }],
          },
        }),
        { ...identity, store },
      ),
    );
    expect(interrupted.at(-1)).toMatchObject({
      terminal: true,
      event: { outcome: { type: "interrupt" } },
    });
    expect(selectRun(store.getSnapshot(), "run").status).toBe("running");
    expect(() =>
      decodeAgUiEvent({ type: "TEXT_MESSAGE_CONTENT", delta: false }),
    ).toThrow("Invalid AG-UI event");
    expect(() => decodeAgUiInput({ runId: "run" })).toThrow(
      "Invalid AG-UI run input",
    );
    await expect(
      collect(
        readAgUiRun(fromEvents(start, { ...finish, runId: "other" }), identity),
      ),
    ).rejects.toThrow("another run");
    await expect(
      collect(readAgUiRun(fromEvents(start), identity)),
    ).rejects.toThrow("before a terminal event");
    await expect(
      collect(
        readAgUiRun(
          fromEvents(start, { type: "STATE_DELTA", delta: [] }),
          identity,
        ),
      ),
    ).rejects.toThrow("initial snapshot");
  });

  it("rejects invalid patches and projects run errors and cancellations", async () => {
    await expect(
      collect(
        readAgUiRun(
          fromEvents(
            start,
            { type: "STATE_SNAPSHOT", snapshot: { count: 1 } },
            {
              type: "STATE_DELTA",
              delta: [{ op: "remove", path: "/missing" }],
            },
          ),
          identity,
        ),
      ),
    ).rejects.toThrow("Invalid AG-UI state delta");
    for (const [event, status] of [
      [{ type: "RUN_ERROR", message: "failed" }, "failed"],
      [{ ...finish, outcome: { type: "cancelled" } }, "cancelled"],
    ]) {
      const store = createRunStore();
      await collect(
        readAgUiRun(fromEvents(start, event), { ...identity, store }),
      );
      expect(selectRun(store.getSnapshot(), "run").status).toBe(status);
    }
  });

  it("stops a pending read and asks the source to close after abort", async () => {
    const controller = new globalThis.AbortController();
    const cleanup = vi.fn(async () => ({ done: true }));
    const source = {
      [Symbol.asyncIterator]() {
        return {
          next: vi
            .fn()
            .mockResolvedValueOnce({ value: start, done: false })
            .mockImplementation(() => new Promise(() => {})),
          return: cleanup,
        };
      },
    };
    const stream = readAgUiRun(source, {
      ...identity,
      signal: controller.signal,
    });
    await expect(stream.next()).resolves.toMatchObject({
      value: { event: start },
    });
    const read = stream.next();
    const cancelled = expect(read).rejects.toMatchObject({
      name: "AbortError",
    });
    controller.abort();
    await cancelled;
    expect(cleanup).toHaveBeenCalledTimes(1);
  });
});

describe("A2A adapter", () => {
  it("uses the official client and keeps native task status and result data", async () => {
    const card = { name: "notes", capabilities: {} };
    const submitted = {
      id: "task",
      contextId: "context",
      status: { state: 1 },
    };
    const completed = {
      ...submitted,
      status: { state: 3 },
      artifacts: [{ artifactId: "notes", parts: [{ text: "result" }] }],
    };
    const sendMessage = vi.fn(async () => submitted);
    const transport = {
      protocolVersion: "1.0",
      protocolName: "JSONRPC",
      sendMessage,
      getTask: vi.fn(async () => completed),
      cancelTask: vi.fn(async () => ({ ...submitted, status: { state: 5 } })),
    };
    const client = new A2aClient(transport, card);
    const factory = { createFromAgentCard: vi.fn(async () => client) };
    const adapter = await connectA2aCard(card, factory);
    expect(factory.createFromAgentCard).toHaveBeenCalledWith(card);
    expect(await adapter.getAgentCard()).toMatchObject({ name: "notes" });
    const runtime = createAgentRuntime({ agents: { notes: adapter.agent } });
    const request = {
      message: {
        messageId: "msg",
        role: 1,
        parts: [{ text: "Summarize notes" }],
      },
    };
    await expect(runtime.run("notes", request).result).resolves.toEqual({
      status: "completed",
      output: submitted,
    });
    expect(sendMessage.mock.calls[0][0]).toMatchObject(request);
    expect(sendMessage.mock.calls[0][1].signal.aborted).toBe(false);
    await expect(adapter.getTask({ id: "task" })).resolves.toEqual(completed);
    await expect(adapter.cancelTask({ id: "task" })).resolves.toMatchObject({
      status: { state: 5 },
    });
    const controller = new globalThis.AbortController();
    controller.abort();
    await expect(
      adaptA2aClient(client).agent.run({
        input: request,
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });
});
