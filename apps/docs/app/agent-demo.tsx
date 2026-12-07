"use client";

import { createMockAgent } from "@react-agent-runtime/core";
import {
  createAgentBindings,
  createAgentClient,
} from "@react-agent-runtime/react";
import { useState } from "react";

const { AgentProvider, useAgent } = createAgentBindings<
  "assistant",
  string,
  string
>();

function DemoControls() {
  const { execute, status } = useAgent("assistant");
  const [message, setMessage] = useState("");
  const busy = status === "initializing" || status === "running";

  async function runDemo() {
    setMessage("");
    const outcome = await execute("Run the demo").result;
    if (outcome.status === "completed") setMessage(outcome.output);
  }

  return (
    <section aria-labelledby="demo-title">
      <h2 id="demo-title">Mock agent demo</h2>
      <button disabled={busy} onClick={runDemo} type="button">
        Run mock agent
      </button>
      <p role="status">{message ? `${status}. ${message}` : status}</p>
    </section>
  );
}

export function AgentDemo() {
  const [client] = useState(() =>
    createAgentClient<"assistant", string, string>({
      agents: { assistant: createMockAgent("Hello from the mock agent.") },
    }),
  );

  return (
    <AgentProvider client={client}>
      <DemoControls />
    </AgentProvider>
  );
}
