# React Agent Runtime

An MIT-licensed TypeScript framework in development for agentic React applications. The workspace contains the framework-independent agent runtime, an external state store, React bindings, streaming transports, provider routing, typed tools, generative UI, workflow orchestration, session memory, prompt composition, knowledge retrieval, and a Next.js App Router documentation shell.

[Documentation and playground](https://deepraj-dev.github.io/react-agent-runtime/) · [npm package](https://www.npmjs.com/package/react-agent-runtime)

## Install

In a React 19 project running on Node.js 24 or newer:

```sh
npm install react-agent-runtime
```

```ts
import { createAgentRuntime, createMockAgent } from "react-agent-runtime";

const runtime = createAgentRuntime({
  agents: { assistant: createMockAgent("Hello from the mock agent.") },
});

const { result } = runtime.run("assistant", { message: "Hello" });
console.log(await result);
```

The main entry point exports the core runtime and React bindings. Import individual features from paths such as `react-agent-runtime/tools`, `react-agent-runtime/workflow`, and `react-agent-runtime/generative-ui/react`. Use `react-agent-runtime/ai-sdk` in your server code.

## Local development

Use Node.js 24 or newer and pnpm 12.10.1.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm dev
```

The site is available at http://localhost:3000. Open `/docs` for the searchable guides or `/playground` for keyless fixtures covering agent runs, streaming, generative UI, approvals, retrieval, workflows, optimistic state, and recording replay. Run `pnpm build` for the production build.

## Full Next.js project example

The [streaming assistant guide](docs/nextjs-example.md) shows how to run the complete React UI and Next.js API route in a standalone npm app or from this repository. For focused App Router examples, see [Next.js package examples](docs/nextjs-packages.md). In your own Next.js App Router project, install:

```sh
npm install react-agent-runtime @ai-sdk/openai@4.0.130 zod@4.6.6
```

## Verification and benchmarks

```sh
pnpm check
pnpm test:eval
pnpm exec playwright install chromium
pnpm test:e2e
pnpm benchmark
```

`pnpm check` includes the deterministic evaluations. Use `pnpm test:eval` to run only the scripted provider and workflow cases. The browser suite starts the production docs build and checks the mock agent, DevTools replay, and the generated interface with keyboard interaction and an axe scan. See the [benchmark baseline](docs/performance.md) for methodology, measured results, and comparison limits.

## Workspace

- `packages/core` owns the framework-independent runtime.
- `packages/react` provides a React 19 provider and typed agent hooks.
- `packages/state` provides immutable application snapshots and agent run state.
- `packages/streaming` provides resumable SSE, NDJSON Fetch, and WebSocket transport readers.
- `packages/providers` provides provider contracts, model routing, and deterministic mocks.
- `packages/tools` provides typed tool registration, validation, execution, and tracing.
- `packages/guardrails` adds conditional tool approvals, reviewer access control, and audit history.
- `packages/generative-ui` validates structured UI documents and renders registered React components.
- `packages/workflow` coordinates named steps, agent handoffs, parallel tasks, and checkpoints.
- `packages/memory` provides scoped conversation history and compaction.
- `packages/context` provides dynamic context sources and budgeted prompt composition.
- `packages/retrieval` provides knowledge contracts, source locations, and prompt preparation.
- `packages/adapters/markdown-rag` adapts Markdown RAG Toolkit search and cited answers.
- `packages/adapters/statelane` uses a React Statelane store through the runtime state interface.
- `packages/adapters/form-studio` registers validated Form Studio Kit forms as generative UI components.
- `packages/adapters/langgraph` adapts a host-supplied compiled graph to a workflow step.
- `packages/adapters/ai-sdk` connects server-configured Vercel AI SDK models.
- `packages/adapters/mcp` connects to host-configured MCP servers and registers allowlisted remote tools.
- `packages/adapters/ag-ui` validates AG-UI events and projects run and state updates.
- `packages/adapters/a2a` connects host-configured A2A peers to runtime agents.
- `packages/devtools` records runtime events and metrics, replays run state, and exposes optional React and OpenTelemetry integrations.
- `apps/docs` is the Next.js documentation app.
- `tests` verifies the compiled library entry points.
- `docs` contains the [architecture](docs/architecture.md) and [decision records](docs/adr).

The SDK and its scoped modules share a release version. Follow the [release guide](docs/releasing.md) for package verification and publishing.

## Use React Statelane and Form Studio Kit

```sh
npm install react-agent-runtime react-statelane@0.3.0 form-studio-kit@0.3.0
```

Use the optional adapters with the host application's copies of React Statelane and Form Studio Kit. The example below uses their 0.3.0 public APIs. Add the Form Studio Kit renderer stylesheet in the application's stylesheet entry.

```tsx
"use client";

import { defineFormStudioComponent } from "react-agent-runtime/form-studio";
import {
  createUiRegistry,
  parseUiDocument,
} from "react-agent-runtime/generative-ui";
import { UiRenderer } from "react-agent-runtime/generative-ui/react";
import { adaptStatelaneStore } from "react-agent-runtime/statelane";
import { parseFormDocument } from "form-studio-kit";
import { builtInFields, FormRenderer } from "form-studio-kit/renderer";
import { createStore } from "react-statelane";
import { useStoreSelector } from "react-statelane/react";

export function createIntakeUi(
  save: (name: string, signal: AbortSignal) => Promise<void>,
) {
  const lane = createStore({ lastName: "" });
  const state = adaptStatelaneStore(lane);
  const registry = createUiRegistry({
    Intake: defineFormStudioComponent({
      parseDocument: (input) => parseFormDocument(input, builtInFields),
      renderer: FormRenderer,
      async onSubmit(values, { signal }) {
        const name = values.name;
        if (typeof name !== "string" || !name.trim()) {
          return { fieldErrors: { name: "Enter your name." } };
        }
        const edit = state.beginTransaction({ lastName: name });
        try {
          signal.throwIfAborted();
          await save(name, signal);
          signal.throwIfAborted();
          edit.commit();
        } catch (error) {
          edit.rollback();
          throw error;
        }
      },
    }),
  });

  return function IntakePanel({ generatedUi }: { generatedUi: unknown }) {
    const lastName = useStoreSelector(lane, (snapshot) => snapshot.lastName);
    const document = parseUiDocument(generatedUi, registry);
    return (
      <>
        {lastName && <p>Latest intake for {lastName}</p>}
        <UiRenderer document={document} />
      </>
    );
  };
}
```

Register the intake component with the application-specific field registry and use a field named `name` for this example. A generated node for `Intake` supplies `props.document` with the Form Studio Kit v1 document. Use the same field registry for parsing and rendering. The host should validate submitted values and authorize writes at its application boundary.

In a knowledge assistant, use the [Markdown RAG adapter](#retrieve-from-markdown-sources) to load citations before generating the intake UI. Pass the intake document through the generative UI registry, and use the adapter's optimistic state to reflect the host's submission.

See [the ecosystem adapter decision record](docs/adr/0014-ecosystem-adapters.md) for the dependency boundaries.

## Try the core runtime

Use the core package from a workspace consumer. A mock agent returns a fixed result without credentials or network requests.

```ts
import { createAgentRuntime, createMockAgent } from "react-agent-runtime/core";

const runtime = createAgentRuntime({
  agents: { assistant: createMockAgent("Hello from the mock agent.") },
});

const unsubscribe = runtime.subscribe((event) => {
  console.log(event.runId, event.sequence, event.type);
});

const run = runtime.run("assistant", "Hello", { sessionId: "demo" });
const result = await run.result;

if (result.status === "completed") {
  console.log(result.output);
}

unsubscribe();
```

A run starts in `initializing`, enters `running` when execution starts, and settles as `completed`, `failed`, or `cancelled`. Subscribe before starting a run to observe its first event. Use `run.cancel()`, a caller-provided `AbortSignal`, or `timeoutMs` to cancel. Custom handlers receive a cancellation signal through their execution context.

The [execution decision record](docs/adr/0004-agent-execution.md) describes the middleware contract and lifecycle guarantees.

## Track application and run state

```sh
npm install react-agent-runtime
```

```ts
import { createStateStore } from "react-agent-runtime/state";

const store = createStateStore({ status: "open", retries: 0 });
const unsubscribe = store.subscribeSelector(
  (snapshot) => snapshot.status,
  (status, previous) => console.log(previous, "→", status),
);

const update = store.beginTransaction({ status: "done" });
console.log(store.getSnapshot().status); // "done"
console.log(store.getConfirmedSnapshot().status); // "open"
update.rollback(); // Restores "open". Use update.commit() to confirm the change.
unsubscribe();
```

Use `setState` for confirmed updates and `batch` to group notifications from synchronous writes. Updates replace the top-level fields they specify. The store accepts plain JSON-compatible data and keeps unchanged branches shared across immutable snapshots.

To track an agent run, create a separate `createRunStore()` for each runtime and subscribe before starting runs. Pass each core lifecycle event to `runStore.applyEvent(event)`. A selector such as `(state) => selectRun(state, runId)` observes one run.

See the [state decision record](docs/adr/0005-state-snapshots-and-transactions.md) for transaction ordering and event handling.

## Bind an agent to React

```sh
npm install react-agent-runtime
```

Create one bindings factory at module scope. Share its provider and hooks across your app. Create a stable client per app instance.

```tsx
"use client";

import { useState } from "react";
import { createMockAgent } from "react-agent-runtime/core";
import {
  createAgentBindings,
  createAgentClient,
} from "react-agent-runtime/react";

const { AgentProvider, useAgent } = createAgentBindings<
  "assistant",
  string,
  string
>();

function AssistantButton() {
  const { status, execute } = useAgent("assistant");

  return (
    <button type="button" onClick={() => execute("Hello")}>
      Run assistant ({status})
    </button>
  );
}

export function Assistant() {
  const [client] = useState(() =>
    createAgentClient<"assistant", string, string>({
      agents: { assistant: createMockAgent("Hello from the mock agent.") },
    }),
  );

  return (
    <AgentProvider client={client}>
      <AssistantButton />
    </AgentProvider>
  );
}
```

`execute()` returns a run handle with a typed `result` promise. The hook follows its latest run and exposes `cancel()` for that run. Use `useAgentState(runId)` for a particular run, `useAgentSelector(selector, equals?)` for derived state, and `useAgentEvents(listener)` for events delivered while the hook is subscribed.

In Next.js, create the provider and client inside a Client Component. The docs homepage includes a working mock example. See the [React bindings decision record](docs/adr/0006-react-bindings.md) for the provider and hydration boundaries.

## Read an ordered stream

```sh
npm install react-agent-runtime
```

```ts
import {
  createFetchTransport,
  readOrderedStream,
} from "react-agent-runtime/streaming";

const controller = new AbortController();
const transport = createFetchTransport("/api/events", { format: "sse" });

for await (const event of readOrderedStream(transport, {
  signal: controller.signal,
  decode(value) {
    if (
      typeof value !== "object" ||
      value === null ||
      !("sequence" in value) ||
      typeof value.sequence !== "number" ||
      !("text" in value) ||
      typeof value.text !== "string"
    ) {
      throw new TypeError("Invalid event payload");
    }

    return { sequence: value.sequence, text: value.text };
  },
})) {
  console.log(event.text);
}
```

The example expects an application endpoint that sends JSON frames with positive, contiguous `sequence` numbers starting at one. Fetch reconnects with the last delivered sequence in the `Last-Event-ID` header. The endpoint must replay later events for resume to work. For WebSocket, supply a connection factory that communicates its `afterSequence` to the server.

Call `controller.abort()` to stop a pending read or reconnect delay. Use `isComplete` when the protocol has a terminal event and an early clean disconnect should trigger a retry. See the [streaming decision record](docs/adr/0007-resumable-streaming.md) for framing and retry behavior.

## Bring your own AI provider

```sh
npm install react-agent-runtime @ai-sdk/openai@4.0.130
```

Configure the API key and model IDs in a server module. The OpenAI example uses the host's `@ai-sdk/openai` package. Set `OPENAI_API_KEY`, `OPENAI_TEXT_MODEL`, and `OPENAI_EMBEDDING_MODEL` in the server environment.

```ts
import { createOpenAI } from "@ai-sdk/openai";
import { createAiSdkProvider } from "react-agent-runtime/ai-sdk";
import { createModelRegistry } from "react-agent-runtime/providers";

const { OPENAI_API_KEY, OPENAI_TEXT_MODEL, OPENAI_EMBEDDING_MODEL } =
  process.env;

if (!OPENAI_API_KEY || !OPENAI_TEXT_MODEL || !OPENAI_EMBEDDING_MODEL) {
  throw new Error("Missing server-side OpenAI configuration.");
}

const openai = createOpenAI({ apiKey: OPENAI_API_KEY });

const models = createModelRegistry({
  openai: createAiSdkProvider({
    models: {
      assistant: { language: openai.chat(OPENAI_TEXT_MODEL) },
      search: { embedding: openai.embedding(OPENAI_EMBEDDING_MODEL) },
    },
    maxRetries: 1,
  }),
});

const result = await models.generateText(
  { primary: { providerId: "openai", modelId: "assistant" } },
  { prompt: "Summarize this release in one sentence." },
);
```

Select an embedding model independently with `models.embed`. Use `models.streamText` for text deltas and a final usage event. A model route can list ordered fallback models. The registry switches models on temporary failures or rate limits before a stream has emitted output. Use `createMockProvider` for development without credentials.

For Next.js, keep this configuration in the Node.js server layer and import it from the route handler. Use a server-only marker on the application configuration module. See the [model provider decision record](docs/adr/0008-model-providers.md) for provider boundaries, retry behavior, and token usage.

## Define and call a tool

```sh
npm install react-agent-runtime zod
```

```ts
import { createToolRegistry, defineTool } from "react-agent-runtime/tools";
import { z } from "zod";

const tools = createToolRegistry({
  double: defineTool({
    description: "Double a number",
    input: z.object({ value: z.number() }).strict(),
    output: z.number(),
    execute: ({ value }) => value * 2,
  }),
});

const value = await tools.execute("double", { value: 3 });
```

Use `executeUnknown` for model-generated calls and `listTools` to discover input schemas. State-changing and destructive tools require an authorization policy supplied by the host. Destructive tools also require validated approval. Keep privileged handlers and their policies in the server application and derive actor identity from the host's authenticated session.

To expose tools to an AI SDK model, pass `createAiSdkTools(tools, { allow: ["double"] })` as the SDK's `tools` value. For orchestration, use the registry with normal async control flow. Tool timeouts and cancellation abort the handler's signal. Handlers need to cooperate to stop work already in progress.

See the [tool execution decision record](docs/adr/0009-tool-execution.md) for policy ordering, retries, and trace details.

## Review tool calls before execution

```sh
npm install react-agent-runtime zod
```

Create the guardrails and tool registry together in the server application. Keep the instance alive while the caller is waiting for review.

```ts
import { createToolGuardrails } from "react-agent-runtime/guardrails";
import { createToolRegistry, defineTool } from "react-agent-runtime/tools";
import { z } from "zod";

const guardrails = createToolGuardrails({
  authorize: ({ actorId }) => actorId === "editor",
  requiresApproval: ({ effect }) => effect === "state-changing",
  canReview: (reviewerId, proposal) =>
    reviewerId === "supervisor" && proposal.actorId === "editor",
  ttlMs: 60_000,
});

const tools = createToolRegistry(
  {
    saveDraft: defineTool({
      description: "Save a draft title.",
      input: z.object({ title: z.string().min(1) }),
      output: z.string(),
      effect: "state-changing",
      execute: ({ title }) => title,
    }),
  },
  guardrails.registryOptions,
);

export function submitDraft(actorId: string, title: string) {
  return tools.execute("saveDraft", { title }, { actorId });
}

export function getDraftProposal(reviewerId: string, approvalId: string) {
  return guardrails.readProposal(reviewerId, approvalId);
}

export function reviewDraft(
  reviewerId: string,
  approvalId: string,
  decision: "approved" | "rejected" | "changes-requested",
) {
  return guardrails.decide(reviewerId, approvalId, decision);
}
```

In an application, the actor's request and the review handler run independently. Derive the actor and reviewer IDs from your server session. Use `listPending(reviewerId)` to find proposals the reviewer can access. Show the proposed input before asking for a decision. To build a review form, use the tool's raw input schema from `listTools()`. Use `changes-requested` to stop the original call, then submit the edited input as a new, independently reviewed call. Keep `history()` on the server, or forward metadata to your audit sink with `onAudit`.

The [guardrails decision record](docs/adr/0015-human-review-and-guardrails.md) describes the lifecycle and deployment boundaries.

## Connect MCP, AG-UI, and A2A

### MCP

```sh
npm install react-agent-runtime @modelcontextprotocol/client@2.4.0 zod
```

Connect a fresh SDK client with a server-owned transport and an exact allowlist. Configure authentication on the transport. Register remote tools through the runtime registry to apply the same validation, authorization, and approval hooks as local tools.

```ts
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { connectMcp } from "react-agent-runtime/mcp";
import { createToolRegistry } from "react-agent-runtime/tools";
import { z } from "zod";

const connection = await connectMcp(
  new Client({ name: "docs-app", version: "1.0.0" }),
  new StreamableHTTPClientTransport(new URL("https://mcp.example.com/mcp")),
  { tools: ["lookup_docs"], resources: ["docs://guide"], prompts: ["style"] },
);

try {
  const tools = createToolRegistry({
    lookup: connection.defineTool("lookup_docs", {
      description: "Read documentation for a topic.",
      effect: "read-only",
      input: z.object({ topic: z.string().min(1) }),
      output: z.string(),
      mapResult(result) {
        const text = result.content?.find((item) => item.type === "text");
        if (!text) throw new Error("Expected text from the MCP tool.");
        return text.text;
      },
    }),
  });
  console.log(await tools.execute("lookup", { topic: "approvals" }));
} finally {
  await connection.close();
}
```

The connection provides `listTools`, `listResources`, and `listPrompts` for discovery. Use `readResource` and `getPrompt` for allowed entries. Classify tool effects in the host and attach [authorization and approval policies](#review-tool-calls-before-execution) where required.

### AG-UI

```sh
npm install react-agent-runtime
```

Validate request objects with `decodeAgUiInput`. Feed one stream of decoded wire events to `readAgUiRun`, passing the expected thread and run IDs. The optional run store receives lifecycle updates. Each frame carries the native event and the current top-level state when available.

```ts
import { readAgUiRun } from "react-agent-runtime/ag-ui";
import { createRunStore } from "react-agent-runtime/state";

export async function readRun(
  source: AsyncIterable<unknown>,
  threadId: string,
  runId: string,
  signal: AbortSignal,
) {
  const store = createRunStore();
  for await (const frame of readAgUiRun(source, {
    agentId: "assistant",
    threadId,
    runId,
    signal,
    store,
  })) {
    console.log(frame.event.type, frame.state);
  }
  return store.getSnapshot();
}
```

Pass the same abort signal to your transport. Text and tool events remain available to the host, which also handles user responses to native interrupts. An interrupt ends the current stream segment and leaves the core run status running.

### A2A

```sh
npm install react-agent-runtime @a2a-js/sdk@1.3.0
```

Discover an approved peer with the SDK and pass its client to `adaptA2aClient`. With an approved agent card, call `connectA2aCard` to let the SDK select the transport.

```ts
import { ClientFactory } from "@a2a-js/sdk/client";
import { adaptA2aClient } from "react-agent-runtime/a2a";
import { createAgentRuntime } from "react-agent-runtime/core";

const client = await new ClientFactory().createFromUrl(
  "https://notes.example.com",
);
const peer = adaptA2aClient(client);
const runtime = createAgentRuntime({ agents: { notes: peer.agent } });
```

Run the agent with an SDK `SendMessageRequest`. Its result carries the remote message or task. Use `getTask`, `cancelTask`, or the adapter's stream methods to manage a remote task and read its artifacts.

See [the protocol adapter decision record](docs/adr/0016-ai-protocol-adapters.md) for the integration boundaries and upstream references.

## Inspect and replay agent runs

```sh
npm install react-agent-runtime
```

The mock agent demo includes a live DevTools panel. Its run filter and replay slider work with live and imported recordings.

```ts
import { createAgentRuntime, createMockAgent } from "react-agent-runtime/core";
import {
  createDevToolsRecorder,
  exportRecording,
  importRecording,
  replayRecording,
} from "react-agent-runtime/devtools";

const runtime = createAgentRuntime({
  agents: { assistant: createMockAgent("Hello from the mock agent") },
});
const recorder = createDevToolsRecorder({ maxEntries: 2_000 });
const detach = runtime.subscribe(recorder.recordRun);

await runtime.run("assistant", "Start").result;

detach();
recorder.stop();
const exported = exportRecording(recorder.getSnapshot());
const recording = importRecording(exported);
const state = replayRecording(recording);
```

- Add `<DevToolsPanel recorder={recorder} />` for a live view or pass `recording={recording}` to inspect an exported session. Import both `DevToolsPanel` and the optional `DevToolsProfiler` from `@react-agent-runtime/devtools/react`.
- Connect `recordTool` to a registry's tool trace callback, `recordAudit` to a guardrails audit callback, and `recordWorkflow` to a workflow runner's event callback. Guardrails already carry tool traces, so use one trace source per registry. Wrap callbacks for multiple registries with a distinct `source` argument.
- Use `recordUsage` with provider token usage and optional prices. Pass composed prompts to `recordPrompt`, passages and citations to `recordRetrieval`, and state snapshots to `recordStateChange`. Use `recordMetric("stream-characters", chunk.length, runId)` when consuming text chunks and `recordTransaction` at transaction boundaries.
- After configuring an OpenTelemetry tracer provider in the host, call `attachOpenTelemetry(recorder)` from `@react-agent-runtime/devtools/opentelemetry`. Attach before starting a run and call the returned disposer during teardown.

Recordings contain anonymized identifiers, lifecycle events, and numeric summaries. Replay reconstructs run state through any timeline position without making provider calls or rerunning tools. See [the DevTools decision record](docs/adr/0017-devtools-and-observability.md).

## Render structured UI

```sh
npm install react-agent-runtime zod
```

```tsx
import {
  createUiRegistry,
  defineUiComponent,
  parseUiDocument,
} from "react-agent-runtime/generative-ui";
import { UiRenderer } from "react-agent-runtime/generative-ui/react";
import { z } from "zod";

const registry = createUiRegistry({
  text: defineUiComponent({
    description: "A plain text paragraph",
    props: z.strictObject({ text: z.string().max(200) }),
    component: ({ text }) => <p>{text}</p>,
  }),
});

const document = parseUiDocument(
  {
    version: 1,
    root: {
      id: "summary",
      component: "text",
      props: { text: "All systems operational." },
    },
  },
  registry,
  { allowedComponents: ["text"] },
);

export function Summary() {
  return <UiRenderer document={document} />;
}
```

Pass decoded model JSON to `parseUiDocument`. Component implementations and their prop schemas belong to the app. Use `registry.list()` to discover their input schemas, and choose which entries to expose to your model.

Use `applyUiUpdate` to replace a node or subtree at a matching revision. Start at revision zero and retain the target node's ID in its replacement. Unchanged branches keep their identity, so the renderer can preserve their React state. In Next.js, pass the JSON description across a server-to-client boundary and validate it with the client registry.

The docs homepage includes a local mock dashboard with an incremental update. See the [generative UI decision record](docs/adr/0010-generative-ui.md) for validation limits and renderer behavior.

## Run a workflow

```sh
npm install react-agent-runtime
```

```ts
import {
  createMemoryCheckpointStore,
  createWorkflowRunner,
} from "react-agent-runtime/workflow";

type ReviewState = { draft: string; approved?: boolean };
const checkpoints = createMemoryCheckpointStore<ReviewState>();
const runner = createWorkflowRunner(
  {
    id: "review",
    start: "draft",
    maxSteps: 4,
    steps: {
      draft: (state) => ({ type: "pause", resumeAt: "review", state }),
      review: (state, { resumeInput }) => ({
        type: "complete",
        state: { ...state, approved: resumeInput === true },
      }),
    },
  },
  { checkpoints },
);

const paused = await runner.run("draft-1", { draft: "Release notes" });
const completed = await runner.resume(paused.runId, { resumeInput: true });
```

Use `createAgentStep` to hand off to a named core agent and `createParallelStep` to join named tasks. A step can continue to another registered step, pause for host input, or complete. After a failure, `resume` starts from the last saved checkpoint.

Use `createLangGraphStep` with a compiled graph supplied by the host. The adapter passes a stable `thread_id` per workflow run and step, plus the abort signal and optional recursion limit. When a graph interrupts, the host maps the interrupt to a workflow pause. On resume, its input mapper constructs the graph's resume command. Keep the graph checkpointer and workflow checkpoint store available across both calls.

See the [workflow decision record](docs/adr/0011-workflow-orchestration.md) for ownership and recovery semantics.

## Compose a prompt with session memory

```sh
npm install react-agent-runtime
```

```ts
import {
  composePrompt,
  createContextRegistry,
  createPromptTemplate,
} from "react-agent-runtime/context";
import {
  createInMemoryAdapter,
  createSessionMemory,
} from "react-agent-runtime/memory";

const memory = createSessionMemory(createInMemoryAdapter(), {
  maxEntries: 30,
  ttlMs: 3_600_000,
});
const scope = {
  ownerId: "user-1",
  agentId: "assistant",
  sessionId: "session-1",
};
await memory.append(scope, "user", "Use concise release notes.");

const template = createPromptTemplate({
  id: "release-notes",
  version: 1,
  instructions: "Draft release notes in plain English.",
});
const sources = createContextRegistry({
  changes: {
    priority: 2,
    load: () => "Improved workflow checkpoint recovery.",
  },
});
const prompt = composePrompt({
  template,
  request: "Draft this week's release notes.",
  history: await memory.list(scope),
  context: await sources.collect(scope),
  budget: { maxTokens: 2_000, reserveOutputTokens: 300 },
});
```

Use the result's `system` and `prompt` fields with the model registry. Supply a tokenizer through `countTokens` for model-specific counting and set the provider's output limit separately. Use `memory.compact` with an app-supplied summary function, `deleteEntry` to remove one entry, and `clear` to erase a session.

In-memory storage is useful for local execution. Use the storage adapter only for appropriate non-sensitive browser data, or implement the memory adapter contract for a server database. See the [memory and context decision record](docs/adr/0012-memory-and-context.md) for retention and token-budget behavior.

## Retrieve from Markdown sources

```sh
npm install react-agent-runtime markdown-rag-toolkit
```

Build a Markdown index with Markdown RAG Toolkit and configure the same embedding model for indexing and search. Configure the toolkit inside a Node.js server module.

```ts
import { ask, search } from "markdown-rag-toolkit";
import {
  createMarkdownRagAnswerProvider,
  createMarkdownRagProvider,
} from "react-agent-runtime/markdown-rag";
import { askKnowledge, searchKnowledge } from "react-agent-runtime/retrieval";

const indexPath = ".mdrag/index.json";
const searchProvider = createMarkdownRagProvider(
  (query, { topK, abortSignal }) =>
    search(query, { indexPath, topK, ...(abortSignal && { abortSignal }) }),
);
const answerProvider = createMarkdownRagAnswerProvider(
  (query, { abortSignal }) =>
    ask(query, { indexPath, ...(abortSignal && { abortSignal }) }),
);

const question = { query: "How do retries work?" };
const passages = await searchKnowledge(searchProvider, {
  ...question,
  limit: 3,
});
const answer = await askKnowledge(answerProvider, question);
```

Passages carry the source path, heading hierarchy, and line range. Answers carry the toolkit's verified quotes and citation numbers. Use `prepareKnowledgePrompt` when you want to use the runtime's model registry to generate text from retrieved evidence. It returns the budgeted prompt and the passages actually included in it.

In React, `useKnowledgeSearch(provider)` exposes `search`, `passages`, `state`, and `cancel`. `useKnowledgeAnswer(provider)` exposes `ask`, `citations`, `state`, and `cancel`. A browser provider can call your application's server endpoint. Render source paths and quotes as text, and resolve any links through the host's document routing policy.

See the [retrieval decision record](docs/adr/0013-knowledge-retrieval.md) for filtering, prompt budgeting, and server ownership.
