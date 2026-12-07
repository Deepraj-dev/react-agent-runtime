/* global AbortController */
import { createAgentRuntime } from "@react-agent-runtime/core";
import {
  createMockProvider,
  createModelRegistry,
  createTextAgent,
  estimateTextCostUsd,
  ProviderError,
} from "@react-agent-runtime/providers";
import { describe, expect, it, vi } from "vitest";

const usage = { inputTokens: 2, outputTokens: 3, totalTokens: 5 };
const primary = { providerId: "primary", modelId: "chat" };
const fallback = { providerId: "fallback", modelId: "chat" };

function textProvider(overrides) {
  return {
    describeModel: () => ({ text: true, streaming: true }),
    ...overrides,
  };
}

describe("model registry", () => {
  it("uses independent text and embedding models and preserves usage", async () => {
    const registry = createModelRegistry({
      mock: createMockProvider({
        chat: { chunks: ["one", " two"], usage },
        vectors: { embedding: [1, 0] },
      }),
    });
    const chat = { providerId: "mock", modelId: "chat" };
    const vectors = { providerId: "mock", modelId: "vectors" };

    expect(registry.describeModel(vectors)).toEqual({
      text: false,
      streaming: false,
      embeddings: true,
    });
    await expect(
      registry.generateText({ primary: chat }, { prompt: "fixture" }),
    ).resolves.toEqual({ model: chat, text: "one two", usage });
    await expect(
      Array.fromAsync(
        registry.streamText({ primary: chat }, { prompt: "fixture" }),
      ),
    ).resolves.toEqual([
      { model: chat, type: "text-delta", text: "one" },
      { model: chat, type: "text-delta", text: " two" },
      { model: chat, type: "finish", usage },
    ]);
    await expect(
      registry.embed({ primary: vectors }, { values: ["a", "b"] }),
    ).resolves.toEqual({
      model: vectors,
      embeddings: [
        [1, 0],
        [1, 0],
      ],
      tokens: undefined,
    });
    await expect(
      registry.embed({ primary: chat }, { values: ["a"] }),
    ).rejects.toMatchObject({
      code: "configuration",
    });
  });

  it("falls back in route order for rate limits and availability failures", async () => {
    const unavailable = { providerId: "unavailable", modelId: "chat" };
    const registry = createModelRegistry({
      primary: textProvider({
        async generateText() {
          throw new ProviderError("rate-limit", "limit");
        },
      }),
      unavailable: textProvider({
        async generateText() {
          throw new ProviderError("unavailable", "offline");
        },
      }),
      fallback: createMockProvider({ chat: { text: "fallback", usage } }),
    });

    await expect(
      registry.generateText(
        { primary, fallback: [unavailable, fallback] },
        { prompt: "fixture" },
      ),
    ).resolves.toEqual({ model: fallback, text: "fallback", usage });
  });

  it("does not fall back after a permanent error or cancellation", async () => {
    const controller = new AbortController();
    const backup = vi.fn();
    const registry = createModelRegistry({
      primary: textProvider({
        async generateText(_model, request) {
          if (request.signal) controller.abort("stop");
          throw new ProviderError(
            request.signal ? "unavailable" : "request",
            "failure",
          );
        },
      }),
      fallback: textProvider({ generateText: backup }),
    });
    const route = { primary, fallback: [fallback] };

    await expect(
      registry.generateText(route, { prompt: "fixture" }),
    ).rejects.toMatchObject({ code: "request" });
    await expect(
      registry.generateText(route, {
        prompt: "fixture",
        signal: controller.signal,
      }),
    ).rejects.toBe("stop");
    expect(backup).not.toHaveBeenCalled();
  });

  it("switches a stream only before delivering output", async () => {
    const fallbackStream = vi.fn(async function* () {
      yield { type: "finish", usage };
    });
    const registry = createModelRegistry({
      primary: textProvider({
        async *streamText(_id, { prompt }) {
          if (prompt === "partial")
            yield { type: "text-delta", text: "partial" };
          throw new ProviderError("unavailable", "offline");
        },
      }),
      fallback: textProvider({ streamText: fallbackStream }),
    });
    const route = { primary, fallback: [fallback] };

    await expect(
      Array.fromAsync(registry.streamText(route, { prompt: "start" })),
    ).resolves.toEqual([{ model: fallback, type: "finish", usage }]);
    const stream = registry.streamText(route, { prompt: "partial" });
    const partial = stream[Symbol.asyncIterator]();
    await expect(partial.next()).resolves.toEqual({
      done: false,
      value: { model: primary, type: "text-delta", text: "partial" },
    });
    await expect(partial.next()).rejects.toMatchObject({ code: "unavailable" });
    expect(fallbackStream).toHaveBeenCalledOnce();
  });

  it("runs a provider through the core agent lifecycle without exposing result data in events", async () => {
    const registry = createModelRegistry({
      primary: createMockProvider({ chat: { text: "answer", usage } }),
    });
    const runtime = createAgentRuntime({
      agents: { text: createTextAgent(registry, { primary }) },
    });
    const listener = vi.fn();
    runtime.subscribe(listener);

    await expect(
      runtime.run("text", { prompt: "private prompt" }).result,
    ).resolves.toEqual({
      status: "completed",
      output: { model: primary, text: "answer", usage },
    });
    expect(listener.mock.calls.map(([event]) => event.type)).toEqual([
      "run.initializing",
      "run.running",
      "run.completed",
    ]);
    expect(JSON.stringify(listener.mock.calls)).not.toContain("private prompt");
    expect(JSON.stringify(listener.mock.calls)).not.toContain("answer");
  });

  it("estimates cost from supplied rates and returns unknown for missing usage", () => {
    const rates = { inputUsdPerMillion: 5, outputUsdPerMillion: 10 };
    expect(estimateTextCostUsd(usage, rates)).toBeCloseTo(0.00004);
    expect(
      estimateTextCostUsd({ ...usage, outputTokens: undefined }, rates),
    ).toBeUndefined();
    expect(() =>
      estimateTextCostUsd(usage, { ...rates, inputUsdPerMillion: -1 }),
    ).toThrow(RangeError);
  });
});
