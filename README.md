# React Agent Runtime

An MIT-licensed TypeScript framework in development for agentic React applications. The workspace contains the framework-independent agent runtime, an external state store, and a Next.js App Router documentation shell.

## Local development

Use Node.js 24 or newer and pnpm 12.10.1.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm dev
```

The docs shell is available at http://localhost:3000. Run `pnpm build` for the production build.

## Workspace

- `packages/core` owns the framework-independent runtime.
- `packages/react` is the React 19 client entry point.
- `packages/state` provides immutable application snapshots and agent run state.
- `apps/docs` is the Next.js documentation app.
- `tests` verifies the compiled library entry points.
- `docs` contains the [architecture](docs/architecture.md) and [decision records](docs/adr).

Packages are private during development.

## Try the core runtime

Use the core package from a workspace consumer. A mock agent returns a fixed result without credentials or network requests.

```ts
import { createAgentRuntime, createMockAgent } from "@react-agent-runtime/core";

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

```ts
import { createStateStore } from "@react-agent-runtime/state";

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
