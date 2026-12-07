import { ProviderError } from "./contracts.js";
import type { ModelProvider, TextResult } from "./contracts.js";

export interface MockModel {
  readonly text?: string;
  readonly chunks?: readonly string[];
  readonly usage?: TextResult["usage"];
  readonly embedding?: readonly number[];
}

const unknownUsage = {
  inputTokens: undefined,
  outputTokens: undefined,
  totalTokens: undefined,
};

export function createMockProvider(
  config: Readonly<Record<string, MockModel>>,
): ModelProvider {
  const models = new Map(Object.entries(config));

  function getModel(id: string): MockModel {
    const model = models.get(id);
    if (!model) throw new ProviderError("configuration", "Unknown mock model.");
    return model;
  }

  return {
    describeModel(id) {
      const model = models.get(id);
      if (!model) return undefined;
      const text = model.text !== undefined || model.chunks !== undefined;
      return {
        text,
        streaming: text,
        embeddings: model.embedding !== undefined,
      };
    },

    async generateText(id, request) {
      request.signal?.throwIfAborted();
      const model = getModel(id);
      const text = model.chunks?.join("") ?? model.text;
      if (text === undefined)
        throw new ProviderError(
          "configuration",
          "Mock model has no text fixture.",
        );
      return { text, usage: model.usage ?? unknownUsage };
    },

    async *streamText(id, request) {
      request.signal?.throwIfAborted();
      const model = getModel(id);
      const chunks =
        model.chunks ?? (model.text === undefined ? undefined : [model.text]);
      if (!chunks)
        throw new ProviderError(
          "configuration",
          "Mock model has no text fixture.",
        );

      for (const text of chunks) {
        request.signal?.throwIfAborted();
        if (text) yield { type: "text-delta", text };
      }
      request.signal?.throwIfAborted();
      yield { type: "finish", usage: model.usage ?? unknownUsage };
    },

    async embed(id, request) {
      request.signal?.throwIfAborted();
      const { embedding } = getModel(id);
      if (!embedding)
        throw new ProviderError(
          "configuration",
          "Mock model has no embedding fixture.",
        );
      return {
        embeddings: request.values.map(() => [...embedding]),
        tokens: undefined,
      };
    },
  };
}
