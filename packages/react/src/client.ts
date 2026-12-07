import { createAgentRuntime } from "@react-agent-runtime/core";
import type { AgentRuntime, RuntimeOptions } from "@react-agent-runtime/core";
import { createRunStore } from "@react-agent-runtime/state";
import type { RunStore } from "@react-agent-runtime/state";

export interface AgentClient<
  AgentId extends string,
  Input,
  Output,
> extends AgentRuntime<AgentId, Input, Output> {
  readonly state: Omit<RunStore, "applyEvent">;
}

export function createAgentClient<AgentId extends string, Input, Output>(
  options: RuntimeOptions<AgentId, Input, Output>,
): AgentClient<AgentId, Input, Output> {
  const runtime = createAgentRuntime(options);
  const { applyEvent, ...state } = createRunStore();

  // The client owns both instances, so the projection lives for the runtime's lifetime.
  runtime.subscribe((event) => {
    applyEvent(event);
  });

  return { ...runtime, state };
}
