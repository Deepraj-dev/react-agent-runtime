import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { describe, expect, it } from "vitest";

const packages = [
  {
    name: "devtools",
    entry: import.meta.resolve("@react-agent-runtime/devtools"),
    load: () => import("@react-agent-runtime/devtools"),
  },
  {
    name: "devtools React inspector",
    entry: import.meta.resolve("@react-agent-runtime/devtools/react"),
    load: () => import("@react-agent-runtime/devtools/react"),
  },
  {
    name: "devtools OpenTelemetry bridge",
    entry: import.meta.resolve("@react-agent-runtime/devtools/opentelemetry"),
    load: () => import("@react-agent-runtime/devtools/opentelemetry"),
  },
  {
    name: "a2a",
    entry: import.meta.resolve("@react-agent-runtime/a2a"),
    load: () => import("@react-agent-runtime/a2a"),
  },
  {
    name: "ag-ui",
    entry: import.meta.resolve("@react-agent-runtime/ag-ui"),
    load: () => import("@react-agent-runtime/ag-ui"),
  },
  {
    name: "mcp",
    entry: import.meta.resolve("@react-agent-runtime/mcp"),
    load: () => import("@react-agent-runtime/mcp"),
  },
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
  {
    name: "guardrails",
    entry: import.meta.resolve("@react-agent-runtime/guardrails"),
    load: () => import("@react-agent-runtime/guardrails"),
  },
  {
    name: "generative-ui",
    entry: import.meta.resolve("@react-agent-runtime/generative-ui"),
    load: () => import("@react-agent-runtime/generative-ui"),
  },
  {
    name: "generative-ui renderer",
    entry: import.meta.resolve("@react-agent-runtime/generative-ui/react"),
    load: () => import("@react-agent-runtime/generative-ui/react"),
  },
  {
    name: "workflow",
    entry: import.meta.resolve("@react-agent-runtime/workflow"),
    load: () => import("@react-agent-runtime/workflow"),
  },
  {
    name: "langgraph",
    entry: import.meta.resolve("@react-agent-runtime/langgraph"),
    load: () => import("@react-agent-runtime/langgraph"),
  },
  {
    name: "memory",
    entry: import.meta.resolve("@react-agent-runtime/memory"),
    load: () => import("@react-agent-runtime/memory"),
  },
  {
    name: "context",
    entry: import.meta.resolve("@react-agent-runtime/context"),
    load: () => import("@react-agent-runtime/context"),
  },
  {
    name: "retrieval",
    entry: import.meta.resolve("@react-agent-runtime/retrieval"),
    load: () => import("@react-agent-runtime/retrieval"),
  },
  {
    name: "markdown-rag",
    entry: import.meta.resolve("@react-agent-runtime/markdown-rag"),
    load: () => import("@react-agent-runtime/markdown-rag"),
  },
  {
    name: "statelane",
    entry: import.meta.resolve("@react-agent-runtime/statelane"),
    load: () => import("@react-agent-runtime/statelane"),
  },
  {
    name: "form-studio",
    entry: import.meta.resolve("@react-agent-runtime/form-studio"),
    load: () => import("@react-agent-runtime/form-studio"),
  },
];

describe("workspace build artifacts", () => {
  for (const { name, entry, load } of packages) {
    it(`loads the ${name} ESM package and emits its declaration file`, async () => {
      await expect(load()).resolves.toBeDefined();
      expect(entry).toMatch(/\/dist\/(index|react|opentelemetry)\.js$/);

      const declaration = new URL(entry.replace(/\.js$/, ".d.ts"));
      expect(readFileSync(declaration, "utf8").trim()).toBeTruthy();
    });
  }

  it("preserves the client boundary in React entry points", () => {
    for (const specifier of [
      "@react-agent-runtime/react",
      "@react-agent-runtime/generative-ui/react",
      "@react-agent-runtime/form-studio",
      "@react-agent-runtime/devtools/react",
    ]) {
      const entry = import.meta.resolve(specifier);
      const source = readFileSync(new URL(entry), "utf8");
      expect(source).toMatch(/^["']use client["'];/);
    }
  });
});
