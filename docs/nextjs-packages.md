# Next.js package examples

Start with a Next.js App Router project using Node.js 24 or newer. Install only the packages listed for the example you choose, add the file at the indicated path, and run `npm run dev` in your app. Use `src/app` instead of `app` if your project has a `src` directory.

- [Runtime and interface](#runtime-and-interface) covers Core, React, State, Streaming, and Generative UI.
- [Models, tools, and workflows](#models-tools-and-workflows) covers Providers, AI SDK, Tools, Guardrails, Workflow, and LangGraph.
- [Knowledge and context](#knowledge-and-context) covers Memory, Context, Retrieval, and Markdown RAG.
- [Protocols and integrations](#protocols-and-integrations) covers MCP, AG-UI, A2A, Statelane, Form Studio, and DevTools.

For an end-to-end OpenAI assistant using the umbrella SDK, see the [full Next.js project](/docs/nextjs-example).

## Runtime and interface

### Core

Return a mock run result from `app/api/agent/route.ts`. Open `/api/agent` to see the output.

```sh
npm install @react-agent-runtime/core
```

```ts
import { createAgentRuntime, createMockAgent } from "@react-agent-runtime/core";

const runtime = createAgentRuntime({
  agents: { assistant: createMockAgent("Hello from the runtime.") },
});

export async function GET() {
  const result = await runtime.run("assistant", "Hello").result;
  return Response.json(result);
}
```

### React

Create `app/agent/page.tsx`. Open `/agent` and click the button to run an agent in the browser.

```sh
npm install @react-agent-runtime/react
```

```tsx
"use client";

import {
  createAgentBindings,
  createAgentClient,
} from "@react-agent-runtime/react";
import { useState } from "react";

const { AgentProvider, useAgent } = createAgentBindings<
  "assistant",
  string,
  string
>();

function RunButton() {
  const { execute, status } = useAgent("assistant");
  return (
    <button onClick={() => execute("Hello")}>Run assistant ({status})</button>
  );
}

export default function AgentPage() {
  const [client] = useState(() =>
    createAgentClient<"assistant", string, string>({
      agents: { assistant: { run: ({ input }) => `Received: ${input}` } },
    }),
  );

  return (
    <AgentProvider client={client}>
      <RunButton />
    </AgentProvider>
  );
}
```

### State

Create `app/state-demo/page.tsx` to preview an optimistic update and roll it back.

```sh
npm install @react-agent-runtime/state
```

```tsx
"use client";

import { createStateStore } from "@react-agent-runtime/state";
import { useState, useSyncExternalStore } from "react";

export default function StatePage() {
  const [store] = useState(() => createStateStore({ saved: false }));
  const state = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getInitialSnapshot,
  );

  function preview() {
    const transaction = store.beginTransaction({ saved: true });
    setTimeout(() => transaction.rollback(), 1200);
  }

  return (
    <button disabled={state.saved} onClick={preview}>
      {state.saved ? "Saving…" : "Preview save"}
    </button>
  );
}
```

### Streaming

Read ordered SSE events in `app/stream/read-events.ts`. Call this helper from a Client Component. The companion route provides a local `/api/events` endpoint.

```sh
npm install @react-agent-runtime/streaming
```

```ts
import {
  createFetchTransport,
  readOrderedStream,
} from "@react-agent-runtime/streaming";

export async function readEvents(
  onText: (text: string) => void,
  signal: AbortSignal,
) {
  const transport = createFetchTransport("/api/events", { format: "sse" });

  for await (const event of readOrderedStream(transport, {
    signal,
    decode(value) {
      if (
        typeof value !== "object" ||
        value === null ||
        !("sequence" in value) ||
        typeof value.sequence !== "number" ||
        !("text" in value) ||
        typeof value.text !== "string"
      ) {
        throw new TypeError("Invalid event");
      }
      return { sequence: value.sequence, text: value.text };
    },
  }))
    onText(event.text);
}
```

Add `app/api/events/route.ts`. A production stream should emit frames incrementally and replay events after the supplied cursor.

```ts
export function GET() {
  const events = [
    { sequence: 1, text: "Hello " },
    { sequence: 2, text: "from Next.js." },
  ];
  return new Response(
    events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""),
    { headers: { "Content-Type": "text/event-stream" } },
  );
}
```

Add `app/stream/page.tsx` and open `/stream` to collect the events. Stopping the stream also preserves any text received so far.

```tsx
"use client";

import { useEffect, useRef, useState } from "react";
import { readEvents } from "./read-events";

export default function StreamPage() {
  const active = useRef<AbortController | null>(null);
  const [text, setText] = useState("");
  const [running, setRunning] = useState(false);
  useEffect(() => () => active.current?.abort(), []);

  async function start() {
    const controller = new AbortController();
    active.current = controller;
    setText("");
    setRunning(true);
    try {
      await readEvents(
        (chunk) => setText((current) => current + chunk),
        controller.signal,
      );
    } catch {
      if (!controller.signal.aborted) setText("Could not read the stream.");
    } finally {
      active.current = null;
      setRunning(false);
    }
  }

  return (
    <>
      <button disabled={running} onClick={() => void start()}>
        Read events
      </button>
      <button disabled={!running} onClick={() => active.current?.abort()}>
        Stop
      </button>
      <p aria-live="polite">{text}</p>
    </>
  );
}
```

### Generative UI

Create `app/summary/page.tsx` to validate a UI document and render its registered component.

```sh
npm install @react-agent-runtime/generative-ui zod
```

```tsx
"use client";

import {
  createUiRegistry,
  defineUiComponent,
  parseUiDocument,
} from "@react-agent-runtime/generative-ui";
import { UiRenderer } from "@react-agent-runtime/generative-ui/react";
import { z } from "zod";

const registry = createUiRegistry({
  summary: defineUiComponent({
    description: "A plain text summary",
    props: z.strictObject({ text: z.string().max(200) }),
    component: ({ text }) => <p>{text}</p>,
  }),
});

export default function SummaryPage() {
  const document = parseUiDocument(
    {
      version: 1,
      root: {
        id: "summary",
        component: "summary",
        props: { text: "All systems operational." },
      },
    },
    registry,
  );
  return <UiRenderer document={document} />;
}
```

## Models, tools, and workflows

### Providers

Add `app/api/model/route.ts` to generate text locally using a mock provider. Open `/api/model`.

```sh
npm install @react-agent-runtime/providers
```

```ts
import {
  createMockProvider,
  createModelRegistry,
} from "@react-agent-runtime/providers";

const models = createModelRegistry({
  local: createMockProvider({ assistant: { text: "Your summary is ready." } }),
});

export async function GET() {
  const result = await models.generateText(
    { primary: { providerId: "local", modelId: "assistant" } },
    { prompt: "Summarize the update." },
  );
  return Response.json({ text: result.text });
}
```

### AI SDK

Use `app/api/model/route.ts` with a live OpenAI model. Set `OPENAI_API_KEY` and `OPENAI_TEXT_MODEL` in `.env.local`, then open `/api/model` locally.

```sh
npm install @react-agent-runtime/ai-sdk @react-agent-runtime/providers @ai-sdk/openai@4.0.130
```

```ts
import { createOpenAI } from "@ai-sdk/openai";
import { createAiSdkProvider } from "@react-agent-runtime/ai-sdk";
import { createModelRegistry } from "@react-agent-runtime/providers";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { OPENAI_API_KEY, OPENAI_TEXT_MODEL } = process.env;
  if (!OPENAI_API_KEY || !OPENAI_TEXT_MODEL) {
    return Response.json(
      { error: "Configure the server model." },
      { status: 503 },
    );
  }

  const openai = createOpenAI({ apiKey: OPENAI_API_KEY });
  const models = createModelRegistry({
    openai: createAiSdkProvider({
      models: { assistant: { language: openai.chat(OPENAI_TEXT_MODEL) } },
    }),
  });
  const result = await models.generateText(
    { primary: { providerId: "openai", modelId: "assistant" } },
    {
      prompt: "Write a one-line greeting.",
      signal: request.signal,
      maxOutputTokens: 64,
    },
  );
  return Response.json({ text: result.text });
}
```

### Tools

Add `app/api/double/route.ts`. Open `/api/double?value=6` to run a typed tool.

```sh
npm install @react-agent-runtime/tools zod
```

```ts
import { createToolRegistry, defineTool } from "@react-agent-runtime/tools";
import { z } from "zod";

const schema = z.object({ value: z.number() });
const tools = createToolRegistry({
  double: defineTool({
    description: "Double a number",
    input: schema,
    output: z.number(),
    execute: ({ value }) => value * 2,
  }),
});

export async function GET(request: Request) {
  const value = new URL(request.url).searchParams.get("value");
  const parsed = schema.safeParse({
    value: value?.trim() ? Number(value) : NaN,
  });
  if (!parsed.success)
    return Response.json({ error: "Pass a valid value." }, { status: 400 });
  return Response.json({ result: await tools.execute("double", parsed.data) });
}
```

### Guardrails

Use `app/review/drafts.ts` as a shared server module for your submission and reviewer handlers. Import it from those handlers and pass actor IDs from your authenticated session.

```sh
npm install @react-agent-runtime/guardrails @react-agent-runtime/tools zod server-only
```

```ts
import "server-only";

import { createToolGuardrails } from "@react-agent-runtime/guardrails";
import { createToolRegistry, defineTool } from "@react-agent-runtime/tools";
import { z } from "zod";

const guardrails = createToolGuardrails({
  authorize: ({ actorId }) => actorId === "editor",
  canReview: (reviewerId) => reviewerId === "supervisor",
});
const tools = createToolRegistry(
  {
    draft: defineTool({
      description: "Accept a draft title after review",
      input: z.object({ title: z.string().trim().min(1) }),
      output: z.string(),
      effect: "state-changing",
      requiresApproval: true,
      execute: ({ title }) => title,
    }),
  },
  guardrails.registryOptions,
);

export const submitDraft = (actorId: string, title: string) =>
  tools.execute("draft", { title }, { actorId });
export const pendingDrafts = (reviewerId: string) =>
  guardrails.listPending(reviewerId);
export const approveDraft = (reviewerId: string, id: string) =>
  guardrails.decide(reviewerId, id, "approved");
```

Keep this in-memory demo in one process so submission and review share the same approval registry. See [Human approvals](/docs/approvals) for the review flow and deployment boundaries.

### Workflow

Create `app/api/draft/route.ts` to execute two sequential steps.

```sh
npm install @react-agent-runtime/workflow
```

```ts
import { createWorkflowRunner } from "@react-agent-runtime/workflow";

const runner = createWorkflowRunner<{ title: string }>({
  id: "draft",
  start: "normalize",
  steps: {
    normalize: ({ title }) => ({
      type: "next",
      step: "format",
      state: { title: title.trim() },
    }),
    format: ({ title }) => ({
      type: "complete",
      state: { title: `Draft: ${title}` },
    }),
  },
});

export async function GET() {
  const run = await runner.run(crypto.randomUUID(), {
    title: "  Shipping update  ",
  });
  return Response.json(run.state);
}
```

### LangGraph

Create `app/api/graph/route.ts`. This example runs an actual compiled graph inside a runtime workflow and needs no API key.

```sh
npm install @react-agent-runtime/langgraph @react-agent-runtime/workflow @langchain/langgraph zod
```

```ts
import { END, START, StateGraph, StateSchema } from "@langchain/langgraph";
import { createLangGraphStep } from "@react-agent-runtime/langgraph";
import { createWorkflowRunner } from "@react-agent-runtime/workflow";
import { z } from "zod";

type State = { title: string };
const graph = new StateGraph(new StateSchema({ title: z.string() }))
  .addNode("normalize", ({ title }) => ({ title: title.trim() }))
  .addEdge(START, "normalize")
  .addEdge("normalize", END)
  .compile();

const runner = createWorkflowRunner<State>({
  id: "graph",
  start: "normalize",
  steps: {
    normalize: createLangGraphStep<State, State, State>({
      graph: { invoke: (input, options) => graph.invoke(input, options) },
      input: (state) => state,
      next: (_state, output) => ({ type: "complete", state: output }),
    }),
  },
});

export async function GET() {
  const run = await runner.run(crypto.randomUUID(), { title: "  Follow up  " });
  return Response.json(run.state);
}
```

## Knowledge and context

### Memory

Create `app/api/memory/route.ts` to write and read a scoped session. Each request uses its own demo session.

```sh
npm install @react-agent-runtime/memory
```

```ts
import {
  createInMemoryAdapter,
  createSessionMemory,
} from "@react-agent-runtime/memory";

export async function GET() {
  const memory = createSessionMemory(createInMemoryAdapter(), {
    maxEntries: 12,
  });
  const scope = { agentId: "assistant", sessionId: crypto.randomUUID() };
  await memory.append(scope, "user", "Prefer short summaries.");
  return Response.json(await memory.list(scope));
}
```

### Context

Create `app/api/prompt/route.ts` to combine instructions and bounded context for a model prompt.

```sh
npm install @react-agent-runtime/context
```

```ts
import {
  composePrompt,
  createContextRegistry,
  createPromptTemplate,
} from "@react-agent-runtime/context";

const sources = createContextRegistry({
  notes: { priority: 1, load: () => "The warehouse closes at 5 p.m." },
});

export async function GET() {
  const result = composePrompt({
    template: createPromptTemplate({
      id: "notes",
      version: 1,
      instructions: "Answer concisely.",
    }),
    request: "When does the warehouse close?",
    context: await sources.collect({ agentId: "assistant", sessionId: "demo" }),
    budget: { maxTokens: 500 },
  });
  return Response.json({ system: result.system, prompt: result.prompt });
}
```

### Retrieval

Create `app/api/knowledge/route.ts` with a local provider. Open `/api/knowledge?q=retention` to see the matching passage and its source.

```sh
npm install @react-agent-runtime/retrieval
```

```ts
import { searchKnowledge } from "@react-agent-runtime/retrieval";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q")?.trim();
  if (!query) return Response.json({ error: "Pass a query." }, { status: 400 });
  const result = await searchKnowledge(
    {
      async retrieve({ query }) {
        return query.toLowerCase().includes("retention")
          ? [
              {
                id: "retention",
                text: "Records are retained for 30 days.",
                score: 1,
                source: {
                  path: "handbook.md",
                  headingPath: ["Retention"],
                  startLine: 3,
                  endLine: 3,
                },
              },
            ]
          : [];
      },
    },
    { query, limit: 3 },
  );
  return Response.json(result);
}
```

### Markdown RAG

Create `app/api/markdown-search/route.ts`. Build a Markdown RAG Toolkit index at `.mdrag/index.json` and configure the same embedding model for indexing and search. The [retrieval guide](/docs/retrieval) explains the adapter setup.

```sh
npm install @react-agent-runtime/markdown-rag @react-agent-runtime/retrieval markdown-rag-toolkit
```

```ts
import { search } from "markdown-rag-toolkit";
import { createMarkdownRagProvider } from "@react-agent-runtime/markdown-rag";
import { searchKnowledge } from "@react-agent-runtime/retrieval";

export const runtime = "nodejs";

const provider = createMarkdownRagProvider((query, { topK, abortSignal }) =>
  search(query, {
    indexPath: ".mdrag/index.json",
    topK,
    ...(abortSignal && { abortSignal }),
  }),
);

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q")?.trim();
  if (!query) return Response.json({ error: "Pass a query." }, { status: 400 });
  return Response.json(
    await searchKnowledge(provider, {
      query,
      limit: 3,
      signal: request.signal,
    }),
  );
}
```

## Protocols and integrations

### MCP

Create `app/api/mcp-tools/route.ts` to list approved tools from an MCP server you control. Set `MCP_SERVER_URL` on the server and supply transport authentication if the endpoint requires it.

```sh
npm install @react-agent-runtime/mcp @modelcontextprotocol/client@2.4.0
```

```ts
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { connectMcp } from "@react-agent-runtime/mcp";

export const runtime = "nodejs";

export async function GET() {
  const url = process.env.MCP_SERVER_URL;
  if (!url)
    return Response.json(
      { error: "Configure MCP_SERVER_URL." },
      { status: 503 },
    );

  const client = new Client({ name: "nextjs-docs", version: "1.0.0" });
  const connection = await connectMcp(
    client,
    new StreamableHTTPClientTransport(new URL(url)),
    { tools: ["lookup_docs"] },
  );
  try {
    const { tools } = await connection.listTools();
    return Response.json(tools.map(({ name }) => name));
  } finally {
    await connection.close();
  }
}
```

### AG-UI

Create `app/api/ag-ui-demo/route.ts` to validate a local event stream and read its projected state.

```sh
npm install @react-agent-runtime/ag-ui
```

```ts
import { readAgUiRun } from "@react-agent-runtime/ag-ui";

async function* events() {
  yield { type: "RUN_STARTED", runId: "demo", threadId: "docs" };
  yield { type: "STATE_SNAPSHOT", snapshot: { title: "Draft ready" } };
  yield { type: "RUN_FINISHED", runId: "demo", threadId: "docs" };
}

export async function GET(request: Request) {
  const frames = [];
  for await (const frame of readAgUiRun(events(), {
    agentId: "assistant",
    runId: "demo",
    threadId: "docs",
    signal: request.signal,
  })) {
    frames.push({ type: frame.event.type, state: frame.state });
  }
  return Response.json(frames);
}
```

### A2A

Create `app/api/agent-card/route.ts` to inspect a trusted peer's agent card. Set `A2A_PEER_URL` to the base URL of an A2A server you control.

```sh
npm install @react-agent-runtime/a2a @a2a-js/sdk@1.3.0
```

```ts
import { ClientFactory } from "@a2a-js/sdk/client";
import { adaptA2aClient } from "@react-agent-runtime/a2a";

export const runtime = "nodejs";

export async function GET() {
  const url = process.env.A2A_PEER_URL;
  if (!url)
    return Response.json({ error: "Configure A2A_PEER_URL." }, { status: 503 });

  const peer = adaptA2aClient(await new ClientFactory().createFromUrl(url));
  const card = await peer.getAgentCard();
  return Response.json({ name: card.name, description: card.description });
}
```

### Statelane

Create `app/lane/page.tsx`. The button uses a Statelane store through the runtime state interface.

```sh
npm install @react-agent-runtime/statelane react-statelane@0.3.0
```

```tsx
"use client";

import { adaptStatelaneStore } from "@react-agent-runtime/statelane";
import { createStore } from "react-statelane";
import { useState, useSyncExternalStore } from "react";

export default function LanePage() {
  const [store] = useState(() =>
    adaptStatelaneStore(createStore({ count: 0 })),
  );
  const { count } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getInitialSnapshot,
  );
  return (
    <button onClick={() => store.setState({ count: count + 1 })}>
      Count: {count}
    </button>
  );
}
```

### Form Studio

Add `app/intake/page.tsx` to render a validated intake document. Import `form-studio-kit/renderer/styles.css` in your root layout.

```sh
npm install @react-agent-runtime/form-studio @react-agent-runtime/generative-ui form-studio-kit@0.3.0
```

```tsx
"use client";

import { defineFormStudioComponent } from "@react-agent-runtime/form-studio";
import {
  createUiRegistry,
  parseUiDocument,
} from "@react-agent-runtime/generative-ui";
import { UiRenderer } from "@react-agent-runtime/generative-ui/react";
import { parseFormDocument } from "form-studio-kit";
import { builtInFields, FormRenderer } from "form-studio-kit/renderer";

const registry = createUiRegistry({
  Intake: defineFormStudioComponent({
    parseDocument: (input) => parseFormDocument(input, builtInFields),
    renderer: FormRenderer,
    onSubmit(values) {
      return typeof values.email === "string"
        ? undefined
        : { fieldErrors: { email: "Enter your work email." } };
    },
  }),
});

export default function IntakePage() {
  const document = parseUiDocument(
    {
      version: 1,
      root: {
        id: "intake",
        component: "Intake",
        props: {
          document: {
            schemaVersion: 1,
            id: "intake",
            title: "Intake",
            fields: [
              {
                id: "email",
                name: "email",
                type: "email",
                label: "Work email",
                required: true,
                config: {},
              },
            ],
          },
        },
      },
    },
    registry,
  );
  return <UiRenderer document={document} />;
}
```

### DevTools

Create `app/trace/page.tsx` to inspect a mock run and replay its events in the browser.

```sh
npm install @react-agent-runtime/devtools @react-agent-runtime/core
```

```tsx
"use client";

import { createAgentRuntime, createMockAgent } from "@react-agent-runtime/core";
import { createDevToolsRecorder } from "@react-agent-runtime/devtools";
import { DevToolsPanel } from "@react-agent-runtime/devtools/react";
import { useEffect, useState } from "react";

export default function TracePage() {
  const [recorder] = useState(() => createDevToolsRecorder());
  const [runtime] = useState(() =>
    createAgentRuntime({
      agents: { demo: createMockAgent("Trace captured.") },
    }),
  );
  useEffect(() => runtime.subscribe(recorder.recordRun), [recorder, runtime]);

  return (
    <>
      <button onClick={() => runtime.run("demo", "Hello")}>Record a run</button>
      <DevToolsPanel recorder={recorder} />
    </>
  );
}
```
