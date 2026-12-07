# React Agent Runtime architecture

The runtime supplies a common execution and presentation model for React applications that use agents. Stage 1 verifies the workspace, package exports, and a Next.js application. Stage 2 implements agent execution, lifecycle events, middleware, and a deterministic mock agent. Stage 3 adds immutable snapshots, selector subscriptions, transactions, and a run-state projection. Stage 4 connects those snapshots to a React provider and typed hooks. Stage 5 adds ordered, resumable stream readers.

| Boundary                                                                                                                  | Responsibility                                                                              | Dependencies                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `packages/core`                                                                                                           | Runtime contracts, lifecycle, typed events, middleware, provider and integration interfaces | ECMAScript and portable Web APIs. No React, Next.js, platform globals, or vendor SDKs.                          |
| `packages/react`                                                                                                          | Typed React provider, hooks, and selector subscriptions                                     | Core contracts and state. React 19 is a peer dependency.                                                        |
| `apps/docs`                                                                                                               | Next.js App Router documentation shell                                                      | React, Next.js, and public core and React entry points.                                                         |
| `packages/state`                                                                                                          | External state store, optimistic transactions, and lifecycle event projection               | Core event types only. No React or vendor packages.                                                             |
| `packages/streaming`                                                                                                      | SSE, NDJSON Fetch, and WebSocket framing and ordered delivery                               | Standard Web APIs. The application supplies the event decoder and resume protocol.                              |
| `packages/tools`, `packages/workflow`, `packages/retrieval`, `packages/memory`, `packages/context`, `packages/guardrails` | Runtime capabilities composing core contracts                                               | Core and explicitly declared capability dependencies. Privileged implementations ship behind server boundaries. |
| `packages/generative-ui`, `packages/devtools`, `packages/testing`                                                         | Schema-driven rendering, inspection, and deterministic test utilities                       | Public contracts and relevant bindings. Inspection is opt-in.                                                   |
| `packages/adapters/*`, `packages/protocols`, `packages/observability`                                                     | Vendor, ecosystem, protocol, and telemetry integrations                                     | Public contracts and the specific external SDK. Core never imports these packages.                              |
| `apps/playground`, `apps/storybook`, `examples/*`                                                                         | Runnable examples and interactive documentation                                             | Public packages only.                                                                                           |

The core, state, React, and streaming packages and the docs app exist today. Event contracts start in core. Split a package out when an independent dependency or execution boundary warrants it.

## Public API strategy

Use explicit ESM package exports and generated declarations. Test consumers against the compiled artifacts. Keep internal source paths private. Stage 1 establishes the entry points. The core exports the [Stage 2 runtime API](../README.md#try-the-core-runtime). The React package exports the [Stage 4 bindings](../README.md#bind-an-agent-to-react).

## Execution and security boundaries

- Server route handlers own provider credentials, authorization, privileged tools, and access to sensitive sources. Browser clients receive serialized, validated events and results only. Do not pass providers, credentials, or tool executors through React Server Component props.
- Core accepts scoped dependencies from its host. Its portable abstractions do not imply that any concrete dependency is safe to bundle into the browser.
- Bind approval, authorization, and validation to the server-side operation. Treat model output, retrieved content, and tool results as untrusted. Generative UI can reference registered component IDs and validated props.
- Keep browser persistence limited to appropriately classified state. Replaying recorded events reconstructs state without calling providers or repeating tool side effects.

## Integration strategy

Own the runtime lifecycle, event model, store, stream coordination, React bindings, component registry, and approval contracts. Use Vercel AI SDK for model access, LangGraph.js, LangChain.js, or Mastra for optional orchestration, and official SDKs for MCP, AG-UI, and A2A where available. Adapt Markdown RAG Toolkit, React Statelane, and Form Studio Kit through their public APIs at the appropriate stage. Validate each dependency and its published entry points when implementing its adapter.
