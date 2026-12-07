# API reference

Install the SDK with `npm install react-agent-runtime`. Import the runtime and React bindings from `react-agent-runtime` and feature APIs from subpaths such as `react-agent-runtime/tools`. The equivalent `@react-agent-runtime/*` packages are also available for individual installation.

## Runtime and React

`createAgentRuntime<AgentId, Input, Output>({ agents, middleware? })` registers named agent handlers. Its `run(agentId, input, { signal?, timeoutMs?, sessionId? })` method returns a run handle with `runId`, `status`, `cancel()`, and a `result` promise. The result is a discriminated union with completed, failed, and cancelled outcomes. `subscribe(listener)` observes lifecycle events and returns an unsubscribe function.

`createAgentClient(config)` creates a React-compatible client with a runtime and a run-state store. Call `createAgentBindings<AgentId, Input, Output>()` once per set of bindings and mount its `AgentProvider` with the matching client.

| Binding                                                        | What it returns                                                                                          |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `useAgent(agentId)`                                            | The latest run, status, and stable execute and cancel controls.                                          |
| `useAgentState(runId)`                                         | A snapshot for one run, or undefined before it exists.                                                   |
| `useAgentSelector(selector, equals?)`                          | A selected value, with optional equality to control re-rendering.                                        |
| `useAgentEvents(listener)`                                     | A subscription cleaned up by React when the component unmounts.                                          |
| `useAgentClient()`                                             | The client supplied by the matching provider.                                                            |
| `useKnowledgeSearch(provider)`, `useKnowledgeAnswer(provider)` | Async retrieval state, result data, and a cancel control. Import these from `react-agent-runtime/react`. |

See the [React hooks guide](/docs/react) and [runtime and state guide](/docs/runtime).

## Models, tooling, and workflow

| Package suffix      | Public entry points                                                                                                                                                       | Typical use                                                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `state`             | `createStateStore(initial)`, `createSelector(...)`, `createRunStore()`, `selectRun(...)`                                                                                  | Take immutable snapshots and manage optimistic transactions.                                                                            |
| `providers`         | `createModelRegistry(providers)`, `createMockProvider(models)`, `createTextAgent(options)`, `estimateTextCostUsd(...)`                                                    | Route text generation, streaming, and embeddings through named models.                                                                  |
| `streaming`         | `createFetchTransport(url, options)`, `createWebSocketTransport(connect, options?)`, `readOrderedStream(transport, options)`                                              | Decode, order, and cancel event streams. Reconnects require a server that can replay missing events.                                    |
| `tools`             | `defineTool(definition)`, `createToolRegistry(tools, options?)`                                                                                                           | Discover definitions with `listTools()`, call typed tools with `execute`, and validate decoded model calls with `executeUnknown`.       |
| `guardrails`        | `createToolGuardrails(options)`                                                                                                                                           | Add authorization, approval requests, and audit events. Use `listPending`, `readProposal`, and `decide` with an authenticated reviewer. |
| `generative-ui`     | `defineUiComponent(definition)`, `createUiRegistry(components)`, `parseUiDocument(value, registry, options?)`, `applyUiUpdate(document, update)`                          | Validate structured UI, apply revision-aware updates, and render with `UiRenderer` from `generative-ui/react`.                          |
| `workflow`          | `createWorkflowRunner(definition, options?)`, `createAgentStep(options)`, `createParallelStep(tasks, join)`, `createMemoryCheckpointStore()`                              | Orchestrate agents and tasks, pause, and resume from a checkpoint.                                                                      |
| `retrieval`         | `searchKnowledge(provider, request)`, `askKnowledge(provider, request)`, `prepareKnowledgePrompt(...)`                                                                    | Retrieve passages, preserve citations, and budget evidence before generation.                                                           |
| `memory`, `context` | `createSessionMemory(...)`, `createInMemoryAdapter()`, `createStorageMemoryAdapter(...)`, `createContextRegistry(...)`, `createPromptTemplate(...)`, `composePrompt(...)` | Keep session-scoped history and construct bounded prompts.                                                                              |
| `devtools`          | `createDevToolsRecorder(options?)`, `exportRecording(recording)`, `importRecording(json)`, `replayRecording(recording, through?)`                                         | Inspect recorded metadata and reconstruct state. Import `DevToolsPanel` from `devtools/react`.                                          |

## Adapters

- Use `createAiSdkProvider` and `createAiSdkTools` from `ai-sdk` on the server to connect host-supplied SDK models and tools. [Model providers](/docs/providers)
- Use `createLangGraphStep` from `langgraph` to invoke a compiled host-owned graph inside a workflow. [LangGraph integration](/docs/langgraph)
- Use the Markdown RAG, Statelane, and Form Studio adapters with host-provided implementations and data. [Retrieval](/docs/retrieval) · [Ecosystem integrations](/docs/ecosystem)
- Use the separate `mcp`, `ag-ui`, and `a2a` packages at their respective protocol boundaries. [Protocol integrations](/docs/protocols)

Run the [full Next.js project](/docs/nextjs-example) to see the core runtime and provider adapter used together.
