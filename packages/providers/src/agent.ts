import type { AgentDefinition } from "@react-agent-runtime/core";
import type {
  ModelRegistry,
  ModelResult,
  ModelRoute,
  TextRequest,
  TextResult,
} from "./contracts.js";

export function createTextAgent(
  registry: ModelRegistry,
  route: ModelRoute,
): AgentDefinition<Omit<TextRequest, "signal">, ModelResult<TextResult>> {
  return {
    run: ({ input, signal }) =>
      registry.generateText(route, { ...input, signal }),
  };
}
