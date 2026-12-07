import { normalizeScope } from "@react-agent-runtime/memory";
import type { MemoryScope } from "@react-agent-runtime/memory";

export interface ContextItem {
  readonly id: string;
  readonly content: string;
  readonly priority?: number;
}

export interface ContextSource {
  readonly priority?: number;
  load(
    scope: MemoryScope,
    signal?: AbortSignal,
  ): string | undefined | PromiseLike<string | undefined>;
}

export interface ContextCollectionOptions {
  readonly include?: readonly string[];
  readonly signal?: AbortSignal;
}

export function createContextRegistry(
  config: Readonly<Record<string, ContextSource>>,
) {
  const sources = new Map(
    Object.entries(config).map(([id, { priority = 0, load }]) => {
      if (!id.trim() || !Number.isFinite(priority))
        throw new TypeError("Invalid context source configuration.");
      return [id, { priority, load }];
    }),
  );

  return {
    listSources: () => [...sources.keys()],

    async collect(
      scope: MemoryScope,
      { include, signal }: ContextCollectionOptions = {},
    ): Promise<readonly ContextItem[]> {
      const identity = normalizeScope(scope);
      signal?.throwIfAborted();

      const selected = (
        include === undefined ? [...sources.keys()] : [...new Set(include)]
      ).map((id) => {
        const source = sources.get(id);
        if (!source) throw new Error("Unknown context source.");
        return { id, ...source };
      });
      const items = await Promise.all(
        selected.map(async ({ id, priority, load }) => {
          const content = await load(identity, signal);
          if (content === undefined) return undefined;
          if (typeof content !== "string")
            throw new TypeError("Context sources must return text.");
          return Object.freeze({ id, priority, content });
        }),
      );
      signal?.throwIfAborted();

      return Object.freeze(items.filter((item) => item !== undefined));
    },
  };
}
