import { ProviderError } from "./contracts.js";
import type {
  ModelCapabilities,
  ModelProvider,
  ModelRef,
  ModelRegistry,
  ModelResult,
  ModelRoute,
} from "./contracts.js";

function canFallback(error: unknown): boolean {
  return (
    error instanceof ProviderError &&
    (error.code === "unavailable" || error.code === "rate-limit")
  );
}

function candidates(route: ModelRoute): readonly ModelRef[] {
  return [route.primary, ...(route.fallback ?? [])];
}

export function createModelRegistry(
  config: Readonly<Record<string, ModelProvider>>,
): ModelRegistry {
  const providers = new Map(Object.entries(config));

  function resolve(
    model: ModelRef,
    capability: keyof ModelCapabilities,
  ): ModelProvider {
    const provider = providers.get(model.providerId);
    if (!provider?.describeModel(model.modelId)?.[capability]) {
      throw new ProviderError(
        "configuration",
        "The selected model does not provide the requested capability.",
      );
    }
    return provider;
  }

  async function run<Result extends object>(
    route: ModelRoute,
    signal: AbortSignal | undefined,
    execute: (model: ModelRef) => Promise<Result>,
  ): Promise<ModelResult<Result>> {
    const models = candidates(route);
    for (const [index, model] of models.entries()) {
      signal?.throwIfAborted();
      try {
        const result = await execute(model);
        signal?.throwIfAborted();
        return { ...result, model };
      } catch (error) {
        signal?.throwIfAborted();
        if (!canFallback(error) || index === models.length - 1) throw error;
      }
    }
    throw new ProviderError(
      "configuration",
      "A model route requires a primary model.",
    );
  }

  return {
    describeModel(model) {
      return providers.get(model.providerId)?.describeModel(model.modelId);
    },

    generateText(route, request) {
      return run(route, request.signal, (model) => {
        const provider = resolve(model, "text");
        if (!provider.generateText)
          throw new ProviderError(
            "configuration",
            "The provider has no text generator.",
          );
        return provider.generateText(model.modelId, request);
      });
    },

    async *streamText(route, request) {
      const models = candidates(route);
      for (const [index, model] of models.entries()) {
        request.signal?.throwIfAborted();
        let emitted = false;
        try {
          const provider = resolve(model, "streaming");
          if (!provider.streamText)
            throw new ProviderError(
              "configuration",
              "The provider has no text stream.",
            );
          for await (const event of provider.streamText(
            model.modelId,
            request,
          )) {
            request.signal?.throwIfAborted();
            emitted = true;
            yield { ...event, model };
            if (event.type === "finish") return;
          }
          throw new ProviderError(
            "unavailable",
            "The provider stream ended without a finish event.",
          );
        } catch (error) {
          request.signal?.throwIfAborted();
          if (emitted || !canFallback(error) || index === models.length - 1)
            throw error;
        }
      }
    },

    embed(route, request) {
      return run(route, request.signal, (model) => {
        const provider = resolve(model, "embeddings");
        if (!provider.embed)
          throw new ProviderError(
            "configuration",
            "The provider has no embedding model.",
          );
        return provider.embed(model.modelId, request);
      });
    },
  };
}
