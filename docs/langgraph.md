# LangGraph integration

Use `@react-agent-runtime/langgraph` to invoke a compiled JavaScript LangGraph graph as one runtime workflow step. The application supplies the graph, its SDK dependency, and any graph checkpointer. The runtime supplies the workflow identity, cancellation signal, and step transitions.

## Compile a graph and attach it to the runner

Add `@langchain/langgraph` to your server workspace consumer. The deterministic graph below normalizes a ticket title, so the example can run without provider credentials.

```ts
import { END, START, StateGraph, StateSchema } from "@langchain/langgraph";
import { createLangGraphStep } from "@react-agent-runtime/langgraph";
import { createWorkflowRunner } from "@react-agent-runtime/workflow";
import { z } from "zod";

type Ticket = { title: string };
const ticket = new StateSchema({ title: z.string() });

const graph = new StateGraph(ticket)
  .addNode("normalize", ({ title }) => ({ title: title.trim() }))
  .addEdge(START, "normalize")
  .addEdge("normalize", END)
  .compile();

const normalize = createLangGraphStep<Ticket, Ticket, Ticket>({
  graph: { invoke: (input, options) => graph.invoke(input, options) },
  input: (state) => state,
  next: (_state, output) => ({
    type: "complete",
    state: { title: output.title },
  }),
  recursionLimit: 8,
});

const runner = createWorkflowRunner<Ticket>({
  id: "ticket",
  start: "normalize",
  steps: { normalize },
});

const result = await runner.run("ticket-1", { title: "  Follow up  " });
console.log(result.state.title); // Follow up
```

The adapter scopes LangGraph’s `thread_id` to the workflow, run, and step. Use distinct run IDs for distinct work and keep the same step ID when resuming graph execution.

## Pauses, persistence, and cancellation

- Compile interrupting graphs with a graph checkpointer. Map an interrupt to a workflow pause, with the current graph step as the resume target. On resume, map validated `context.resumeInput` to a LangGraph `Command({ resume: value })` in the step’s input mapper.
- Use a durable store for the outer workflow and a durable LangGraph checkpointer when you need recovery across restarts. Retrying a step that writes externally requires idempotency at the application boundary.
- Pass a signal to the workflow runner. The adapter forwards it to `graph.invoke`. Custom graph nodes should also respect cancellation when they call external services.

See [runtime workflows](/docs/workflows), the [LangGraph JavaScript examples](https://docs.langchain.com/oss/javascript/langgraph/thinking-in-langgraph), and the [workflow decision record](docs/adr/0011-workflow-orchestration.md).
