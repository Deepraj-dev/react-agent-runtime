"use client";

import { createAgentRuntime } from "@react-agent-runtime/core";
import type { DevToolsRecorder } from "@react-agent-runtime/devtools";
import {
  createMockProvider,
  createModelRegistry,
} from "@react-agent-runtime/providers";
import {
  createAgentStep,
  createWorkflowRunner,
} from "@react-agent-runtime/workflow";
import { useEffect, useId, useRef, useState } from "react";
import { Dropdown, TextField } from "./controls";

const reviewModes = [
  { value: "quick", label: "Quick review" },
  { value: "detailed", label: "Detailed review" },
] as const;
type ReviewMode = (typeof reviewModes)[number]["value"];

const reviewModels = createModelRegistry({
  quick: createMockProvider({
    review: { text: "Ready for a teammate to review." },
  }),
  detailed: createMockProvider({
    review: {
      text: "Confirm the owner, deadline, and acceptance criteria before assigning this work.",
    },
  }),
});

interface ReviewState {
  request: string;
  provider: ReviewMode;
  draft: string;
  review: string;
}

export function MultiAgentDemo({ recorder }: { recorder: DevToolsRecorder }) {
  const scope = useId();
  const active = useRef<AbortController | null>(null);
  const nextRun = useRef(0);
  const [request, setRequest] = useState("Prepare an onboarding checklist");
  const [provider, setProvider] = useState<ReviewMode>("quick");
  const [result, setResult] = useState<ReviewState>();
  const [status, setStatus] = useState("Ready to hand off a task.");
  const [agents] = useState(() =>
    createAgentRuntime<"writer" | "reviewer", ReviewState, string>({
      agents: {
        writer: {
          run: ({ input }) => `Draft task: ${input.request}`,
        },
        reviewer: {
          async run({ input, signal }) {
            const review = await reviewModels.generateText(
              { primary: { providerId: input.provider, modelId: "review" } },
              { prompt: input.draft, signal },
            );
            return review.text;
          },
        },
      },
    }),
  );
  const [workflow] = useState(() =>
    createWorkflowRunner<ReviewState>(
      {
        id: "draft-review",
        start: "draft",
        maxSteps: 2,
        steps: {
          draft: createAgentStep({
            runtime: agents,
            agent: "writer",
            input: (state: ReviewState) => state,
            next: (state, draft) => ({
              type: "next",
              step: "review",
              state: { ...state, draft },
            }),
          }),
          review: createAgentStep({
            runtime: agents,
            agent: "reviewer",
            input: (state: ReviewState) => state,
            next: (state, review) => ({
              type: "complete",
              state: { ...state, review },
            }),
          }),
        },
      },
      { onEvent: (event) => recorder.recordWorkflow(event) },
    ),
  );

  useEffect(() => {
    const unsubscribe = agents.subscribe((event) =>
      recorder.recordRun({ ...event, runId: `${scope}/${event.runId}` }),
    );
    return () => {
      active.current?.abort();
      active.current = null;
      unsubscribe();
    };
  }, [agents, recorder, scope]);

  async function runWorkflow() {
    if (active.current || !request.trim()) return;
    const controller = new AbortController();
    active.current = controller;
    setStatus("Running the writer and reviewer…");
    setResult(undefined);
    try {
      const run = await workflow.run(
        `${scope}/handoff/${++nextRun.current}`,
        { request: request.trim(), provider, draft: "", review: "" },
        { signal: controller.signal },
      );
      if (active.current === controller) {
        setResult(run.state);
        setStatus("Both agents completed the workflow.");
      }
    } catch {
      if (active.current === controller)
        setStatus("The workflow could not finish. Try again.");
    } finally {
      if (active.current === controller) active.current = null;
    }
  }

  return (
    <section aria-labelledby="multi-agent-title">
      <h2 id="multi-agent-title">Hand off work between agents</h2>
      <p className="scenario-description">
        The writer drafts a task. The reviewer receives that draft and uses the
        selected local mock provider.
      </p>
      <div className="scenario-fields scenario-fields-paired">
        <TextField
          label="Task request"
          value={request}
          maxLength={120}
          onChange={(event) => setRequest(event.target.value)}
        />
        <Dropdown
          label="Reviewer provider"
          options={reviewModes}
          value={provider}
          onChange={setProvider}
        />
      </div>
      <button
        className="button button-primary"
        type="button"
        disabled={!request.trim() || status.startsWith("Running")}
        onClick={() => void runWorkflow()}
      >
        Run both agents
      </button>
      <p role="status" className="scenario-note">
        {status}
      </p>
      {result && (
        <div className="scenario-result">
          <h3>Writer output</h3>
          <p>{result.draft}</p>
          <h3>Reviewer output</h3>
          <p>{result.review}</p>
        </div>
      )}
    </section>
  );
}
