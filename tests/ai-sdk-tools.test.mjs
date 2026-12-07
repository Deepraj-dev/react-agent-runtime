/* global AbortController, Response */
import { createOpenAI } from "@ai-sdk/openai";
import { createAiSdkTools } from "@react-agent-runtime/ai-sdk";
import { createToolRegistry, defineTool } from "@react-agent-runtime/tools";
import { generateText } from "ai";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

function makeTool(overrides = {}) {
  return defineTool({
    description: "Double the given value",
    input: z.object({ value: z.number() }).strict(),
    output: z.number(),
    execute: ({ value }) => value * 2,
    ...overrides,
  });
}

describe("AI SDK tool bridge", () => {
  it("executes a model-issued call through the allowlisted, validated registry", async () => {
    const fetch = vi.fn(async () =>
      Response.json({
        id: "fixture",
        object: "chat.completion",
        model: "fixture-chat",
        created: 1,
        choices: [
          {
            index: 0,
            message: {
              role: "assistant",
              content: null,
              tool_calls: [
                {
                  id: "call-fixture",
                  type: "function",
                  function: { name: "double", arguments: '{"value":3}' },
                },
              ],
            },
            finish_reason: "tool_calls",
          },
        ],
        usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
      }),
    );
    const openai = createOpenAI({
      apiKey: "fixture-key",
      baseURL: "https://provider.example/v1",
      fetch,
    });
    const registry = createToolRegistry({
      double: makeTool(),
      private: makeTool(),
    });

    const tools = createAiSdkTools(registry, {
      allow: ["double"],
      runId: "run-1",
    });
    const result = await generateText({
      model: openai.chat("fixture-chat"),
      prompt: "Double 3",
      tools,
    });

    expect(result.toolResults[0]).toMatchObject({
      toolName: "double",
      output: 6,
    });
    const request = JSON.parse(fetch.mock.calls[0][1].body);
    expect(request.tools.map(({ function: entry }) => entry.name)).toEqual([
      "double",
    ]);
    expect(request.tools[0].function.parameters).toMatchObject({
      required: ["value"],
    });
    expect(() => createAiSdkTools(registry, { allow: ["unknown"] })).toThrow(
      "unregistered",
    );
  });

  it("keeps registry permissions and cancellation in effect for SDK execution", async () => {
    const execute = vi.fn(() => 0);
    const authorize = vi.fn(({ actorId }) => actorId === "operator");
    const registry = createToolRegistry(
      {
        write: makeTool({ effect: "state-changing", execute }),
      },
      { authorize },
    );

    const denied = createAiSdkTools(registry, {
      allow: ["write"],
      actorId: "reader",
    });
    const context = { toolCallId: "call-fixture", messages: [] };
    await expect(
      denied.write.execute({ value: 1 }, context),
    ).rejects.toMatchObject({ code: "permission-denied" });

    const controller = new AbortController();
    controller.abort();
    const tools = createAiSdkTools(registry, {
      allow: ["write"],
      actorId: "operator",
    });
    await expect(
      tools.write.execute(
        { value: 1 },
        { ...context, abortSignal: controller.signal },
      ),
    ).rejects.toMatchObject({ code: "cancelled" });
    expect(authorize).toHaveBeenCalledOnce();
    expect(execute).not.toHaveBeenCalled();
  });
});
