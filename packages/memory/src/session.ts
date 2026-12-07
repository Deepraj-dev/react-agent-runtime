import { normalizeScope } from "./contracts.js";
import type {
  MemoryAdapter,
  MemoryEntry,
  MemoryOptions,
  SessionMemory,
} from "./contracts.js";

function integer(name: string, value: number, min: number): number {
  if (!Number.isSafeInteger(value) || value < min) {
    throw new RangeError(`${name} must be a safe integer of at least ${min}.`);
  }
  return value;
}

export function createSessionMemory(
  adapter: MemoryAdapter,
  { maxEntries = 50, ttlMs, now = Date.now }: MemoryOptions = {},
): SessionMemory {
  integer("maxEntries", maxEntries, 1);
  if (ttlMs !== undefined) integer("ttlMs", ttlMs, 1);

  function clock(): number {
    return integer("timestamp", now(), 0);
  }

  function retain(
    entries: readonly MemoryEntry[],
    timestamp: number,
  ): MemoryEntry[] {
    return entries
      .filter(
        ({ expiresAt }) => expiresAt === undefined || timestamp < expiresAt,
      )
      .slice(-maxEntries);
  }

  function metadata(content: string, timestamp: number, expiresAt?: number) {
    if (typeof content !== "string" || !content.trim())
      throw new TypeError("Memory content must be nonempty text.");
    const deadline =
      ttlMs === undefined
        ? expiresAt
        : Math.min(expiresAt ?? Infinity, timestamp + ttlMs);

    return {
      content,
      createdAt: timestamp,
      ...(deadline === undefined
        ? {}
        : { expiresAt: integer("expiresAt", deadline, 0) }),
    };
  }

  return {
    async list(scope) {
      const entries = await adapter.read(normalizeScope(scope));
      return Object.freeze(
        retain(entries, clock()).map((entry) => Object.freeze({ ...entry })),
      );
    },

    async append(scope, role, content) {
      if (role !== "user" && role !== "assistant")
        throw new TypeError("Invalid memory role.");
      const identity = normalizeScope(scope);
      const id = crypto.randomUUID();
      const committed = await adapter.update(identity, (current) => {
        const timestamp = clock();
        const entry = {
          id,
          ...metadata(content, timestamp),
          kind: "message",
          role,
        } as const;
        return retain([...current, entry], timestamp);
      });
      const entry = committed.find((value) => value.id === id);
      if (!entry)
        throw new Error("Memory adapter did not commit the appended entry.");
      return Object.freeze({ ...entry });
    },

    async compact(scope, summarize, { keepRecent = 4, signal } = {}) {
      const identity = normalizeScope(scope);
      integer("keepRecent", keepRecent, 0);
      signal?.throwIfAborted();
      const current = retain(await adapter.read(identity), clock());
      const prefix = current.slice(0, Math.max(0, current.length - keepRecent));
      if (prefix.length < 2) return undefined;

      signal?.throwIfAborted();
      const content = await summarize(
        Object.freeze(prefix.map((entry) => Object.freeze({ ...entry }))),
        signal,
      );
      signal?.throwIfAborted();

      let earliestExpiry: number | undefined;
      for (const { expiresAt } of prefix) {
        if (expiresAt !== undefined)
          earliestExpiry = Math.min(earliestExpiry ?? Infinity, expiresAt);
      }
      const summary = Object.freeze({
        id: crypto.randomUUID(),
        ...metadata(content, clock(), earliestExpiry),
        kind: "summary",
      } as const);
      const committed = await adapter.update(identity, (entries) => {
        signal?.throwIfAborted();
        const kept = retain(entries, clock());
        if (!prefix.every((entry, index) => kept[index]?.id === entry.id))
          return entries;
        return [summary, ...kept.slice(prefix.length)];
      });

      return committed.some(({ id }) => id === summary.id)
        ? summary
        : undefined;
    },

    async deleteEntry(scope, id) {
      await adapter.update(normalizeScope(scope), (entries) =>
        retain(entries, clock()).filter((entry) => entry.id !== id),
      );
    },

    async clear(scope) {
      await adapter.clear(normalizeScope(scope));
    },

    async prune(scope) {
      await adapter.update(normalizeScope(scope), (entries) =>
        retain(entries, clock()),
      );
    },
  };
}
