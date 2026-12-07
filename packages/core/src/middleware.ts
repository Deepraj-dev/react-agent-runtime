import type {
  AgentContext,
  AgentDefinition,
  AgentMiddleware,
} from "./contracts.js";

export async function executeAgent<Input, Output>(
  agent: AgentDefinition<Input, Output>,
  middleware: readonly AgentMiddleware<Input, Output>[],
  context: AgentContext<Input>,
): Promise<Output> {
  async function dispatch(index: number): Promise<Output> {
    context.signal.throwIfAborted();

    const layer = middleware[index];
    if (!layer) return agent.run(context);

    let active = true;
    let called = false;

    try {
      return await layer(context, () => {
        if (!active || called) {
          throw new Error(
            "Middleware must call next() at most once, while it is running.",
          );
        }

        called = true;
        const downstream = dispatch(index + 1);
        // Keep a detached rejection from escaping if the middleware throws or drops next().
        void downstream.catch(() => {});
        return downstream;
      });
    } finally {
      active = false;
    }
  }

  return dispatch(0);
}
