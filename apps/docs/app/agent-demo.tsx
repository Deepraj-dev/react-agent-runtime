"use client";

import { createMockAgent } from "@react-agent-runtime/core";
import { createDevToolsRecorder } from "@react-agent-runtime/devtools";
import type { DevToolsRecorder } from "@react-agent-runtime/devtools";
import { DevToolsPanel } from "@react-agent-runtime/devtools/react";
import {
  createAgentBindings,
  createAgentClient,
} from "@react-agent-runtime/react";
import { useEffect, useId, useState } from "react";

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
      <p className="scenario-description">
        Run a fixed response through the same lifecycle used by provider-backed
        agents.
      </p>
      <button
        className="button button-primary"
        disabled={busy}
        onClick={runDemo}
        type="button"
      >
        Run mock agent
      </button>
      <p role="status" className="scenario-note">
        {message ? `${status}. ${message}` : status}
      </p>
    </section>
  );
}

export function AgentDemo({
  recorder: sharedRecorder,
}: { recorder?: DevToolsRecorder } = {}) {
  const scope = useId();
  const [localRecorder] = useState(createDevToolsRecorder);
  const recorder = sharedRecorder ?? localRecorder;
  const [client] = useState(() =>
    createAgentClient<"assistant", string, string>({
      agents: { assistant: createMockAgent("Hello from the mock agent.") },
    }),
  );
  useEffect(
    () =>
      client.subscribe((event) =>
        recorder.recordRun({
          ...event,
          runId: `${scope}/${event.runId}`,
        }),
      ),
    [client, recorder, scope],
  );

  return (
    <AgentProvider client={client}>
      <DemoControls />
      {sharedRecorder === undefined && <DevToolsPanel recorder={recorder} />}
    </AgentProvider>
  );
}
