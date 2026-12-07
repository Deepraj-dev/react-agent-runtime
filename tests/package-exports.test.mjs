import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { describe, expect, it } from "vitest";

const packages = [
  {
    name: "core",
    entry: import.meta.resolve("@react-agent-runtime/core"),
    load: () => import("@react-agent-runtime/core"),
  },
  {
    name: "react",
    entry: import.meta.resolve("@react-agent-runtime/react"),
    load: () => import("@react-agent-runtime/react"),
  },
  {
    name: "state",
    entry: import.meta.resolve("@react-agent-runtime/state"),
    load: () => import("@react-agent-runtime/state"),
  },
  {
    name: "streaming",
    entry: import.meta.resolve("@react-agent-runtime/streaming"),
    load: () => import("@react-agent-runtime/streaming"),
  },
  {
    name: "providers",
    entry: import.meta.resolve("@react-agent-runtime/providers"),
    load: () => import("@react-agent-runtime/providers"),
  },
  {
    name: "ai-sdk",
    entry: import.meta.resolve("@react-agent-runtime/ai-sdk"),
    load: () => import("@react-agent-runtime/ai-sdk"),
  },
  {
    name: "tools",
    entry: import.meta.resolve("@react-agent-runtime/tools"),
    load: () => import("@react-agent-runtime/tools"),
  },
];

describe("workspace build artifacts", () => {
  for (const { name, entry, load } of packages) {
    it(`loads the ${name} ESM package and emits its declaration file`, async () => {
      await expect(load()).resolves.toBeDefined();
      expect(entry).toMatch(/\/dist\/index\.js$/);

      const declaration = new URL("index.d.ts", entry);
      expect(readFileSync(declaration, "utf8").trim()).toBeTruthy();
    });
  }

  it("preserves the React client boundary in the compiled entry point", () => {
    const entry = import.meta.resolve("@react-agent-runtime/react");
    const source = readFileSync(new URL(entry), "utf8");
    expect(source).toMatch(/^["']use client["'];/);
  });
});
