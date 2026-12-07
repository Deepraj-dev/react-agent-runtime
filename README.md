# React Agent Runtime

An MIT-licensed TypeScript framework in development for agentic React applications. The workspace contains the framework-independent agent runtime and a Next.js App Router documentation shell.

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
