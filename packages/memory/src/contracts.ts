export interface MemoryScope {
  readonly ownerId?: string;
  readonly agentId: string;
  readonly sessionId: string;
}

export type MemoryRole = "user" | "assistant";

export type MemoryEntry = {
  readonly id: string;
  readonly content: string;
  readonly createdAt: number;
  readonly expiresAt?: number;
} & (
  | { readonly kind: "message"; readonly role: MemoryRole }
  | { readonly kind: "summary" }
);

type Awaitable<T> = T | PromiseLike<T>;

export interface MemoryAdapter {
  read(scope: MemoryScope): Awaitable<readonly MemoryEntry[]>;
  clear(scope: MemoryScope): Awaitable<void>;
  /** Apply one atomic put or delete for the scope and return the committed entries. */
  update(
    scope: MemoryScope,
    apply: (current: readonly MemoryEntry[]) => readonly MemoryEntry[],
  ): Awaitable<readonly MemoryEntry[]>;
}

export interface MemoryOptions {
  readonly maxEntries?: number;
  readonly ttlMs?: number;
  readonly now?: () => number;
}

export interface CompactionOptions {
  readonly keepRecent?: number;
  readonly signal?: AbortSignal;
}

export type MemorySummarizer = (
  entries: readonly MemoryEntry[],
  signal?: AbortSignal,
) => Awaitable<string>;

export interface SessionMemory {
  list(scope: MemoryScope): Promise<readonly MemoryEntry[]>;
  append(
    scope: MemoryScope,
    role: MemoryRole,
    content: string,
  ): Promise<MemoryEntry>;
  compact(
    scope: MemoryScope,
    summarize: MemorySummarizer,
    options?: CompactionOptions,
  ): Promise<MemoryEntry | undefined>;
  deleteEntry(scope: MemoryScope, id: string): Promise<void>;
  clear(scope: MemoryScope): Promise<void>;
  prune(scope: MemoryScope): Promise<void>;
}

export function normalizeScope({
  ownerId,
  agentId,
  sessionId,
}: MemoryScope): MemoryScope {
  for (const value of [
    ...(ownerId === undefined ? [] : [ownerId]),
    agentId,
    sessionId,
  ]) {
    if (typeof value !== "string" || !value.trim()) {
      throw new TypeError("Memory scope IDs must be nonempty strings.");
    }
  }
  return Object.freeze({
    agentId,
    sessionId,
    ...(ownerId === undefined ? {} : { ownerId }),
  });
}

export function scopeKey(scope: MemoryScope): string {
  const { ownerId, agentId, sessionId } = normalizeScope(scope);
  return JSON.stringify([ownerId ?? null, agentId, sessionId]);
}
