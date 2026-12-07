import { z } from "zod";
import { scopeKey } from "./contracts.js";
import type { MemoryAdapter, MemoryEntry } from "./contracts.js";

export interface MemoryStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const entry = {
  id: z.string().min(1),
  content: z.string().min(1),
  createdAt: z.number().int().nonnegative(),
  expiresAt: z.number().int().nonnegative().optional(),
};
const storedEntries = z.array(
  z.discriminatedUnion("kind", [
    z.strictObject({
      ...entry,
      kind: z.literal("message"),
      role: z.enum(["user", "assistant"]),
    }),
    z.strictObject({ ...entry, kind: z.literal("summary") }),
  ]),
);

function snapshot(entries: readonly MemoryEntry[]): readonly MemoryEntry[] {
  return Object.freeze(entries.map((value) => Object.freeze({ ...value })));
}

export function createInMemoryAdapter(): MemoryAdapter {
  const scopes = new Map<string, readonly MemoryEntry[]>();
  return {
    read: (scope) => scopes.get(scopeKey(scope)) ?? [],
    clear(scope) {
      scopes.delete(scopeKey(scope));
    },
    update(scope, apply) {
      const key = scopeKey(scope);
      const next = snapshot(apply(scopes.get(key) ?? []));
      if (next.length) scopes.set(key, next);
      else scopes.delete(key);
      return next;
    },
  };
}

export function createStorageMemoryAdapter(
  storage: MemoryStorage,
  namespace = "react-agent-runtime",
): MemoryAdapter {
  const keyFor = (scope: Parameters<MemoryAdapter["read"]>[0]) =>
    `${JSON.stringify(namespace)}:memory:v1:${scopeKey(scope)}`;

  function read(key: string): readonly MemoryEntry[] {
    const value = storage.getItem(key);
    if (value === null) return [];
    let raw: unknown;
    try {
      raw = JSON.parse(value) as unknown;
    } catch {
      throw new Error("Stored session memory is not valid JSON.");
    }

    const parsed = storedEntries.safeParse(raw);
    if (!parsed.success)
      throw new Error("Stored session memory has an invalid format.");

    return snapshot(
      parsed.data.map(({ expiresAt, ...value }) => ({
        ...value,
        ...(expiresAt === undefined ? {} : { expiresAt }),
      })),
    );
  }

  return {
    read: (scope) => read(keyFor(scope)),
    clear: (scope) => storage.removeItem(keyFor(scope)),
    update(scope, apply) {
      const key = keyFor(scope);
      const next = snapshot(apply(read(key)));
      if (next.length) storage.setItem(key, JSON.stringify(next));
      else storage.removeItem(key);
      return next;
    },
  };
}
