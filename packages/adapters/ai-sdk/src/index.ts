import {
  APICallError,
  RetryError,
  embedMany,
  generateText,
  streamText,
} from "ai";
import type { EmbeddingModel, LanguageModel, LanguageModelUsage } from "ai";
import { ProviderError } from "@react-agent-runtime/providers";
import type {
  ModelProvider,
  TextRequest,
  TextUsage,
} from "@react-agent-runtime/providers";

export interface AiSdkModel {
  readonly language?: Exclude<LanguageModel, string>;
  readonly embedding?: Exclude<EmbeddingModel, string>;
}

export interface AiSdkProviderOptions {
  readonly models: Readonly<Record<string, AiSdkModel>>;
  readonly maxRetries?: number;
}

function usage({
  inputTokens,
  outputTokens,
  totalTokens,
}: LanguageModelUsage): TextUsage {
  return { inputTokens, outputTokens, totalTokens };
}

function normalize(error: unknown, signal?: AbortSignal): never {
  signal?.throwIfAborted();

  const failure = RetryError.isInstance(error) ? error.lastError : error;
  if (APICallError.isInstance(failure)) {
    if (failure.statusCode === 429) {
      throw new ProviderError(
        "rate-limit",
        "Model provider rate limit reached.",
      );
    }
    if (failure.isRetryable) {
      throw new ProviderError(
        "unavailable",
        "The model provider is temporarily unavailable.",
      );
    }
  }

  // SDK failures can contain request bodies, response data, and credential-bearing URLs.
  throw new ProviderError("request", "The model provider request failed.");
}

function textOptions(request: TextRequest, maxRetries: number) {
  return {
    prompt: request.prompt,
    maxRetries,
    ...(request.system === undefined ? {} : { system: request.system }),
    ...(request.signal === undefined ? {} : { abortSignal: request.signal }),
    ...(request.maxOutputTokens === undefined
      ? {}
      : { maxOutputTokens: request.maxOutputTokens }),
  };
}

export function createAiSdkProvider({
  models,
  maxRetries = 0,
}: AiSdkProviderOptions): ModelProvider {
  if (!Number.isSafeInteger(maxRetries) || maxRetries < 0) {
    throw new RangeError("maxRetries must be a nonnegative safe integer.");
  }
  const registry = new Map(Object.entries(models));

  function language(id: string) {
    const model = registry.get(id)?.language;
    if (!model || typeof model === "string") {
      throw new ProviderError(
        "configuration",
        "Configure an AI SDK language model instance on the server.",
      );
    }
    return model;
  }

  return {
    describeModel(id) {
      const model = registry.get(id);
      if (!model) return undefined;
      const text = !!model.language && typeof model.language !== "string";
      return {
        text,
        streaming: text,
        embeddings: !!model.embedding && typeof model.embedding !== "string",
      };
    },

    async generateText(id, request) {
      request.signal?.throwIfAborted();
      const model = language(id);
      try {
        const result = await generateText({
          model,
          ...textOptions(request, maxRetries),
        });
        if (result.finishReason === "error") {
          throw new ProviderError(
            "request",
            "The model returned a generation error.",
          );
        }
        return { text: result.text, usage: usage(result.totalUsage) };
      } catch (error) {
        normalize(error, request.signal);
      }
    },

    async *streamText(id, request) {
      request.signal?.throwIfAborted();
      const model = language(id);
      const controller = new AbortController();
      const signal = request.signal
        ? AbortSignal.any([request.signal, controller.signal])
        : controller.signal;
      let finished = false;

      try {
        const result = streamText({
          model,
          ...textOptions({ ...request, signal }, maxRetries),
        });
        const reader = result.fullStream.getReader();
        try {
          while (true) {
            const chunk = await reader.read();
            signal.throwIfAborted();
            if (chunk.done) break;

            const part = chunk.value;
            if (part.type === "text-delta" && part.text) {
              yield { type: "text-delta", text: part.text };
            } else if (
              part.type === "finish" &&
              part.finishReason !== "error"
            ) {
              finished = true;
              yield { type: "finish", usage: usage(part.totalUsage) };
              return;
            } else if (part.type === "error") {
              throw part.error;
            } else if (part.type === "abort" || part.type === "finish") {
              throw new Error("Provider ended the stream with an error.");
            }
          }
          throw new Error("Provider ended before the finish event.");
        } finally {
          // The SDK tees its stream. Abort upstream before cancelling our branch on early exit.
          if (!finished) controller.abort();
          void reader.cancel().catch(() => {});
          reader.releaseLock();
        }
      } catch (error) {
        normalize(error, request.signal);
      }
    },

    async embed(id, request) {
      request.signal?.throwIfAborted();
      const model = registry.get(id)?.embedding;
      if (!model || typeof model === "string") {
        throw new ProviderError(
          "configuration",
          "Configure an AI SDK embedding model instance on the server.",
        );
      }
      try {
        const result = await embedMany({
          model,
          values: [...request.values],
          maxRetries,
          ...(request.signal === undefined
            ? {}
            : { abortSignal: request.signal }),
        });
        return { embeddings: result.embeddings, tokens: result.usage.tokens };
      } catch (error) {
        normalize(error, request.signal);
      }
    },
  };
}

export { createAiSdkTools } from "./tools.js";
export type { AiSdkToolOptions } from "./tools.js";
