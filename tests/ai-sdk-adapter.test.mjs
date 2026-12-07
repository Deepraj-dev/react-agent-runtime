/* global AbortController, Headers, ReadableStream, Response, TextEncoder, process */
import { spawnSync } from "node:child_process";
import { createOpenAI } from "@ai-sdk/openai";
import { createAiSdkProvider } from "@react-agent-runtime/ai-sdk";
import { createModelRegistry } from "@react-agent-runtime/providers";
import { describe, expect, it, vi } from "vitest";

const usage = { inputTokens: 2, outputTokens: 3, totalTokens: 5 };
const providerUsage = {
  prompt_tokens: 2,
  completion_tokens: 3,
  total_tokens: 5,
};
const chat = { providerId: "sdk", modelId: "chat" };

function setup(fetch, options = {}) {
  const openai = createOpenAI({
    apiKey: "fixture-key",
    baseURL: "https://provider.example/v1",
    fetch,
  });
  return createModelRegistry({
    sdk: createAiSdkProvider({
      models: {
        chat: { language: openai.chat("fixture-chat") },
        vector: { embedding: openai.embedding("fixture-vector") },
      },
      ...options,
    }),
  });
}

function chatResponse() {
  return Response.json({
    id: "fixture",
    object: "chat.completion",
    model: "fixture-chat",
    created: 1,
    choices: [
      {
        index: 0,
        message: { role: "assistant", content: "hello" },
        finish_reason: "stop",
      },
    ],
    usage: providerUsage,
  });
}

function sse(part) {
  return `data: ${JSON.stringify({ id: "fixture", model: "fixture-chat", ...part })}\n\n`;
}

describe("Vercel AI SDK adapter", () => {
  it("uses the configured server model, sends BYOK authorisation and normalizes text usage", async () => {
    const fetch = vi.fn(async () => chatResponse());
    const registry = setup(fetch);

    await expect(
      registry.generateText(
        { primary: chat },
        { prompt: "fixture prompt", maxOutputTokens: 16 },
      ),
    ).resolves.toEqual({ text: "hello", model: chat, usage });
    const [input, init] = fetch.mock.calls[0];
    expect(String(input)).toBe("https://provider.example/v1/chat/completions");
    expect(new Headers(init.headers).get("authorization")).toBe(
      "Bearer fixture-key",
    );
    expect(JSON.parse(init.body)).toMatchObject({
      model: "fixture-chat",
      max_tokens: 16,
    });
  });

  it("streams text deltas followed by normalized usage", async () => {
    const fetch = vi.fn(
      async () =>
        new Response(
          sse({
            choices: [
              { index: 0, delta: { role: "assistant", content: "hel" } },
            ],
          }) +
            sse({
              choices: [
                { index: 0, delta: { content: "lo" }, finish_reason: "stop" },
              ],
            }) +
            sse({ choices: [], usage: providerUsage }) +
            "data: [DONE]\n\n",
          { headers: { "Content-Type": "text/event-stream" } },
        ),
    );
    const registry = setup(fetch);

    await expect(
      Array.fromAsync(
        registry.streamText({ primary: chat }, { prompt: "fixture" }),
      ),
    ).resolves.toEqual([
      { model: chat, type: "text-delta", text: "hel" },
      { model: chat, type: "text-delta", text: "lo" },
      { model: chat, type: "finish", usage },
    ]);
  });

  it("uses the embedding model independently and includes embedding token usage", async () => {
    const fetch = vi.fn(async () =>
      Response.json({
        object: "list",
        data: [
          { object: "embedding", index: 0, embedding: [0, 1] },
          { object: "embedding", index: 1, embedding: [1, 0] },
        ],
        model: "fixture-vector",
        usage: { prompt_tokens: 4, total_tokens: 4 },
      }),
    );
    const registry = setup(fetch);
    const model = { providerId: "sdk", modelId: "vector" };

    await expect(
      registry.embed({ primary: model }, { values: ["one", "two"] }),
    ).resolves.toEqual({
      model,
      embeddings: [
        [0, 1],
        [1, 0],
      ],
      tokens: 4,
    });
    expect(String(fetch.mock.calls[0][0])).toBe(
      "https://provider.example/v1/embeddings",
    );
  });

  it("normalizes rate limits and omits raw SDK error data", async () => {
    const fetch = vi.fn(async () =>
      Response.json(
        {
          error: {
            message: "fixture secret in vendor diagnostic",
            type: "rate_limit_exceeded",
            code: "fixture",
          },
        },
        { status: 429 },
      ),
    );
    const registry = setup(fetch);

    const result = registry.generateText(
      { primary: chat },
      { prompt: "fixture" },
    );
    await expect(result).rejects.toMatchObject({
      code: "rate-limit",
      message: "Model provider rate limit reached.",
    });
    await expect(result).rejects.not.toHaveProperty("cause");
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("uses the configured SDK retry budget for a temporary failure", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const fetch = vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({ error: { message: "unavailable" } }, { status: 503 }),
        )
        .mockImplementationOnce(async () => chatResponse());
      const registry = setup(fetch, { maxRetries: 1 });
      const assertion = expect(
        registry.generateText({ primary: chat }, { prompt: "fixture" }),
      ).resolves.toMatchObject({ text: "hello" });

      await vi.runAllTimersAsync();
      await assertion;
      expect(fetch).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("blocks adapter resolution under the browser export condition", () => {
    const probe = spawnSync(
      process.execPath,
      [
        "--conditions=browser",
        "--input-type=module",
        "-e",
        'await import("@react-agent-runtime/ai-sdk")',
      ],
      { encoding: "utf8" },
    );

    expect(probe.status).toBe(1);
    expect(probe.stderr).toContain("ERR_PACKAGE_PATH_NOT_EXPORTED");
  });

  it("aborts the upstream SDK request when the consumer stops after a delta", async () => {
    const encoder = new TextEncoder();
    const fetch = vi.fn(async (_input, init) => {
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              sse({
                choices: [{ index: 0, delta: { content: "hello" } }],
              }),
            ),
          );
          init.signal.addEventListener(
            "abort",
            () => controller.error(init.signal.reason),
            { once: true },
          );
        },
      });
      return new Response(body, {
        headers: { "Content-Type": "text/event-stream" },
      });
    });
    const registry = setup(fetch);

    for await (const event of registry.streamText(
      { primary: chat },
      { prompt: "fixture" },
    )) {
      expect(event).toMatchObject({ type: "text-delta", text: "hello" });
      break;
    }

    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
  });

  it("does not call a provider if the caller has already cancelled", async () => {
    const fetch = vi.fn();
    const registry = setup(fetch);
    const controller = new AbortController();
    controller.abort("stop");

    await expect(
      registry.generateText(
        { primary: chat },
        { prompt: "fixture", signal: controller.signal },
      ),
    ).rejects.toBe("stop");
    expect(fetch).not.toHaveBeenCalled();
  });
});
