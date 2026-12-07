# React Agent Runtime

Install the full SDK in a React 19 project using Node.js 24 or newer.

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

The main entry point exports the core runtime and React bindings. Individual features are available from subpaths such as `react-agent-runtime/tools`, `react-agent-runtime/workflow`, and `react-agent-runtime/generative-ui/react`. Use `react-agent-runtime/ai-sdk` in Node.js server code.

See the [project README](https://github.com/Deepraj-dev/react-agent-runtime#readme) for guides and the [full Next.js project example](https://github.com/Deepraj-dev/react-agent-runtime/blob/main/docs/nextjs-example.md).
