/* global AbortController */
import {
  createInMemoryAdapter,
  createSessionMemory,
  createStorageMemoryAdapter,
} from "@react-agent-runtime/memory";
import { describe, expect, it, vi } from "vitest";

const scope = {
  ownerId: "user-1",
  agentId: "assistant",
  sessionId: "session-1",
};

function storageFixture() {
  const records = new Map();
  const storage = {
    getItem: (key) => records.get(key) ?? null,
    setItem: (key, value) => {
      records.set(key, value);
    },
    removeItem: (key) => {
      records.delete(key);
    },
  };
  return { records, storage };
}

describe("session memory", () => {
  it("isolates history by owner, agent, and session", async () => {
    const memory = createSessionMemory(createInMemoryAdapter());
    await memory.append(scope, "user", "original");
    await memory.append({ ...scope, ownerId: "user-2" }, "user", "other owner");
    await memory.append(
      { ...scope, agentId: "other-agent" },
      "assistant",
      "other agent",
    );
    await memory.append(
      { ...scope, sessionId: "session-2" },
      "user",
      "other session",
    );

    expect((await memory.list(scope)).map(({ content }) => content)).toEqual([
      "original",
    ]);
    expect(
      await memory.list({ agentId: "assistant", sessionId: "session-1" }),
    ).toEqual([]);
    await expect(memory.list({ ...scope, ownerId: null })).rejects.toThrow(
      TypeError,
    );
  });

  it("bounds entries in append order and returns frozen snapshots", async () => {
    const adapter = createInMemoryAdapter();
    const memory = createSessionMemory(adapter, { maxEntries: 2 });

    await Promise.all([
      memory.append(scope, "user", "one"),
      memory.append(scope, "assistant", "two"),
      memory.append(scope, "user", "three"),
    ]);
    const history = await memory.list(scope);
    expect(history.map(({ content }) => content)).toEqual(["two", "three"]);
    expect(await adapter.read(scope)).toHaveLength(2);
    expect(Object.isFrozen(history)).toBe(true);
    expect(Object.isFrozen(history[0])).toBe(true);

    await memory.deleteEntry(scope, history[0].id);
    expect((await memory.list(scope)).map(({ content }) => content)).toEqual([
      "three",
    ]);
  });

  it("starts retention when a queued append reaches the storage update", async () => {
    let time = 100;
    let release;
    const queued = new Promise((resolve) => {
      release = resolve;
    });
    const storage = createInMemoryAdapter();
    const memory = createSessionMemory(
      {
        ...storage,
        async update(identity, apply) {
          await queued;
          return storage.update(identity, apply);
        },
      },
      { ttlMs: 10, now: () => time },
    );

    const pending = memory.append(scope, "user", "queued message");
    time = 120;
    release();
    const entry = await pending;

    expect(entry).toMatchObject({ createdAt: 120, expiresAt: 130 });
    expect(await memory.list(scope)).toEqual([entry]);
  });

  it("excludes expired entries and prunes their physical storage", async () => {
    let time = 100;
    const adapter = createInMemoryAdapter();
    const memory = createSessionMemory(adapter, { ttlMs: 10, now: () => time });

    await memory.append(scope, "user", "expires first");
    time = 105;
    await memory.append(scope, "assistant", "still present");
    time = 110;
    expect((await memory.list(scope)).map(({ content }) => content)).toEqual([
      "still present",
    ]);
    await memory.prune(scope);
    expect(await adapter.read(scope)).toHaveLength(1);
  });

  it("persists through a new storage adapter and can erase corrupted records", async () => {
    const { records, storage } = storageFixture();
    const writer = createSessionMemory(
      createStorageMemoryAdapter(storage, "app"),
    );
    const reader = createSessionMemory(
      createStorageMemoryAdapter(storage, "app"),
    );
    await writer.append(scope, "user", "session fixture");

    const history = await reader.list(scope);
    expect(history[0].content).toBe("session fixture");
    expect(createStorageMemoryAdapter(storage, "other").read(scope)).toEqual(
      [],
    );

    const [key] = records.keys();
    records.set(key, "{malformed");
    await expect(reader.list(scope)).rejects.toThrow("not valid JSON");
    await reader.clear(scope);
    expect(records.size).toBe(0);
  });

  it("replaces an older prefix with a summary and preserves recent and concurrent entries", async () => {
    let time = 0;
    const memory = createSessionMemory(createInMemoryAdapter(), {
      ttlMs: 100,
      now: () => time,
    });
    await memory.append(scope, "user", "first");
    time = 10;
    await memory.append(scope, "assistant", "second");
    await memory.append(scope, "user", "third");

    const result = await memory.compact(
      scope,
      async (history) => {
        expect(history.map(({ content }) => content)).toEqual([
          "first",
          "second",
        ]);
        await memory.append(scope, "assistant", "fourth");
        return "summary of the first exchange";
      },
      { keepRecent: 1 },
    );

    expect(result).toMatchObject({ kind: "summary", expiresAt: 100 });
    expect((await memory.list(scope)).map(({ content }) => content)).toEqual([
      "summary of the first exchange",
      "third",
      "fourth",
    ]);
  });

  it("does not recreate cleared history after an asynchronous summary", async () => {
    const memory = createSessionMemory(createInMemoryAdapter());
    await memory.append(scope, "user", "first");
    await memory.append(scope, "assistant", "second");

    const result = await memory.compact(
      scope,
      async () => {
        await memory.clear(scope);
        await memory.append(scope, "user", "a new conversation");
        return "old summary";
      },
      { keepRecent: 0 },
    );

    expect(result).toBeUndefined();
    expect((await memory.list(scope)).map(({ content }) => content)).toEqual([
      "a new conversation",
    ]);
  });

  it("leaves history untouched when summary generation fails or is cancelled", async () => {
    const memory = createSessionMemory(createInMemoryAdapter());
    await memory.append(scope, "user", "first");
    await memory.append(scope, "assistant", "second");
    const before = await memory.list(scope);
    const controller = new AbortController();

    await expect(
      memory.compact(
        scope,
        () => {
          throw new Error("summary failed");
        },
        { keepRecent: 0 },
      ),
    ).rejects.toThrow("summary failed");
    const summarize = vi.fn((_history, signal) => {
      expect(signal).toBe(controller.signal);
      controller.abort("stop");
      return "late summary";
    });
    await expect(
      memory.compact(scope, summarize, {
        keepRecent: 0,
        signal: controller.signal,
      }),
    ).rejects.toBe("stop");
    expect(await memory.list(scope)).toEqual(before);
  });
});
