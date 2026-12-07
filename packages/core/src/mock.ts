import type { AgentDefinition } from "./contracts.js";

export function createMockAgent<Output>(
  output: Output,
): AgentDefinition<unknown, Output> {
  return { run: () => output };
}
