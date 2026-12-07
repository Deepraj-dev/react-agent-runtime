# ADR 0006 — Bind React to an app-scoped agent client

Each client creates a core runtime and connects its lifecycle events to a run store before the first run. The runtime and projection share a lifetime. The provider passes a stable client through context, and it does not subscribe to the runtime itself. Define the bindings factory once at module scope to share the typed context. Create a separate client for each app instance, including instances rendered during SSR.

Use React's external-store subscription for run selectors. Cache the selection for each snapshot and preserve its identity when the comparator reports equality. The initial snapshot is the server and hydration snapshot. Subsequent client reads use the live store. Server Components render a Client Component that configures the client, so only serializable props cross that boundary.

Each `useAgent` instance tracks its latest execution. The caller keeps the run handle for the result or to control other concurrent runs. Changing providers or agent IDs leaves existing runs under their original client and handle. Consumers that need event side effects subscribe using `useAgentEvents`, which removes the listener when it changes or unmounts.

The docs demo executes an in-process mock. Streaming transports and real model provider integrations arrive in later stages.
