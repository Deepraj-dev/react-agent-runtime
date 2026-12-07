"use client";

import { createAgentRuntime, type AgentRun } from "@react-agent-runtime/core";
import type { DevToolsRecorder } from "@react-agent-runtime/devtools";
import {
  createToolGuardrails,
  type PendingApproval,
} from "@react-agent-runtime/guardrails";
import {
  createMockProvider,
  createModelRegistry,
} from "@react-agent-runtime/providers";
import { useKnowledgeSearch } from "@react-agent-runtime/react";
import type { RetrievalProvider } from "@react-agent-runtime/retrieval";
import {
  createStateStore,
  type StateTransaction,
} from "@react-agent-runtime/state";
import { createToolRegistry, defineTool } from "@react-agent-runtime/tools";
import {
  createParallelStep,
  createWorkflowRunner,
} from "@react-agent-runtime/workflow";
import Link from "next/link";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { z } from "zod";
import { CheckboxField, Dropdown, TextField } from "./controls";

type RecorderProps = { recorder: DevToolsRecorder };

const mockModels = [
  { value: "concise", label: "Concise" },
  { value: "detailed", label: "Detailed" },
] as const;

export function StreamingDemo({ recorder }: RecorderProps) {
  const scope = useId();
  const [topic, setTopic] = useState("Tool approvals");
  const [model, setModel] = useState<"concise" | "detailed">("concise");
  const [output, setOutput] = useState("");
  const [status, setStatus] = useState("Idle");
  const current = useRef<AgentRun<void> | undefined>(undefined);
  const [runtime] = useState(() =>
    createAgentRuntime({
      agents: {
        streaming: {
          async run({
            input,
            runId,
            signal,
          }: {
            input: { topic: string; model: string };
            runId: string;
            signal: AbortSignal;
          }) {
            const chunks =
              input.model === "concise"
                ? [
                    `Topic: ${input.topic}. `,
                    "Start an agent run, stream its response, and inspect the timeline.",
                  ]
                : [
                    `Topic: ${input.topic}.\n`,
                    "1. Start a run with the chosen provider.\n",
                    "2. Stream text deltas into the interface.\n",
                    "3. Inspect the finished run in DevTools.",
                  ];
            const provider = createModelRegistry({
              mock: createMockProvider({
                [input.model]: {
                  chunks,
                  usage: {
                    inputTokens: 12,
                    outputTokens: input.model === "concise" ? 22 : 42,
                    totalTokens: input.model === "concise" ? 34 : 54,
                  },
                },
              }),
            });
            for await (const event of provider.streamText(
              { primary: { providerId: "mock", modelId: input.model } },
              { prompt: input.topic, signal },
            )) {
              if (event.type === "text-delta") {
                await new Promise<void>((resolve) =>
                  window.setTimeout(resolve, 180),
                );
                signal.throwIfAborted();
                setOutput((previous) => previous + event.text);
                recorder.recordMetric(
                  "stream-characters",
                  event.text.length,
                  `${scope}/${runId}`,
                );
              } else
                recorder.recordUsage(event.usage, {
                  runId: `${scope}/${runId}`,
                });
            }
          },
        },
      },
    }),
  );

  useEffect(() => {
    const unsubscribe = runtime.subscribe((event) =>
      recorder.recordRun({ ...event, runId: `${scope}/${event.runId}` }),
    );
    return () => {
      current.current?.cancel();
      current.current = undefined;
      unsubscribe();
    };
  }, [recorder, runtime, scope]);

  function start() {
    if (current.current || !topic.trim()) return;
    setOutput("");
    setStatus("Streaming");
    const run = runtime.run("streaming", { topic: topic.trim(), model });
    current.current = run;
    void run.result.then((result) => {
      if (current.current !== run) return;
      current.current = undefined;
      setStatus(
        result.status === "completed"
          ? "Completed"
          : result.status === "cancelled"
            ? "Cancelled"
            : "Run failed",
      );
    });
  }

  return (
    <section aria-labelledby="stream-demo-title">
      <h2 id="stream-demo-title">Stream a response</h2>
      <p className="scenario-description">
        Choose a fixture model and watch text arrive in chunks. Cancel before
        the response finishes to inspect the cancellation.
      </p>
      <div className="scenario-fields scenario-fields-paired">
        <TextField
          label="Topic"
          value={topic}
          maxLength={96}
          onChange={(event) => setTopic(event.target.value)}
        />
        <Dropdown
          label="Mock model"
          options={mockModels}
          value={model}
          onChange={setModel}
        />
      </div>
      <div className="scenario-actions">
        <button
          className="button button-primary"
          type="button"
          onClick={start}
          disabled={status === "Streaming" || !topic.trim()}
        >
          Start stream
        </button>
        <button
          className="button button-secondary"
          type="button"
          disabled={status !== "Streaming"}
          onClick={() => current.current?.cancel()}
        >
          Cancel stream
        </button>
      </div>
      <p role="status" className="scenario-note">
        {status}
      </p>
      <pre className="scenario-output">
        {output || "Response will appear here."}
      </pre>
    </section>
  );
}

export function ApprovalDemo({ recorder }: RecorderProps) {
  const [title, setTitle] = useState("Publish release notes");
  const [result, setResult] = useState("No draft has been saved.");
  const [pending, setPending] = useState<readonly PendingApproval[]>([]);
  const current = useRef<AbortController | undefined>(undefined);
  const [review] = useState(() => {
    const guardrails = createToolGuardrails({
      authorize: ({ actorId }) => actorId === "demo-editor",
      canReview: (reviewerId) => reviewerId === "demo-reviewer",
      onAudit(event) {
        recorder.recordAudit(event, "playground-review");
        if (event.type !== "tool.trace")
          setPending(guardrails.listPending("demo-reviewer"));
      },
    });
    const tools = createToolRegistry(
      {
        saveDraft: defineTool({
          description: "Save a local draft title.",
          input: z.object({ title: z.string().trim().min(1).max(90) }),
          output: z.string(),
          effect: "state-changing",
          requiresApproval: true,
          execute: ({ title }) => title,
        }),
      },
      guardrails.registryOptions,
    );
    return { guardrails, tools };
  });

  useEffect(
    () => () => {
      current.current?.abort();
      current.current = undefined;
    },
    [],
  );

  async function propose() {
    if (current.current || !title.trim()) return;
    const controller = new AbortController();
    current.current = controller;
    setResult("Waiting for review…");
    try {
      const saved = await review.tools.execute(
        "saveDraft",
        { title },
        { actorId: "demo-editor", signal: controller.signal },
      );
      if (current.current === controller) setResult(`Saved locally: ${saved}`);
    } catch {
      if (current.current === controller) setResult("The draft was not saved.");
    } finally {
      if (current.current === controller) current.current = undefined;
    }
  }

  return (
    <section aria-labelledby="approval-demo-title">
      <h2 id="approval-demo-title">Review a tool action</h2>
      <p className="scenario-description">
        The registry checks permission and waits for a reviewer before saving a
        local draft.
      </p>
      <div className="scenario-fields">
        <TextField
          label="Draft title"
          value={title}
          maxLength={90}
          onChange={(event) => setTitle(event.target.value)}
        />
      </div>
      <button
        type="button"
        className="button button-primary"
        onClick={() => void propose()}
        disabled={result === "Waiting for review…" || !title.trim()}
      >
        Request approval
      </button>
      <p role="status" className="scenario-output">
        {result}
      </p>
      {pending.map((approval) => {
        const proposal = review.guardrails.readProposal(
          "demo-reviewer",
          approval.id,
        );
        const input = z
          .object({ title: z.string() })
          .safeParse(proposal?.input);
        return (
          <div key={approval.id} className="scenario-result">
            <h3>Save this draft?</h3>
            {input.success && <p>{input.data.title}</p>}
            <div className="scenario-actions">
              <button
                className="button button-primary"
                type="button"
                onClick={() =>
                  review.guardrails.decide(
                    "demo-reviewer",
                    approval.id,
                    "approved",
                  )
                }
              >
                Approve
              </button>
              <button
                className="button button-secondary"
                type="button"
                onClick={() =>
                  review.guardrails.decide(
                    "demo-reviewer",
                    approval.id,
                    "rejected",
                  )
                }
              >
                Reject
              </button>
            </div>
          </div>
        );
      })}
    </section>
  );
}

const knowledge = [
  {
    id: "streaming",
    title: "Streaming",
    text: "The ordered reader de-duplicates frames and reconnects from the last delivered sequence.",
  },
  {
    id: "approvals",
    title: "Approvals",
    text: "The tool registry validates input and checks authorization before a tool handler executes.",
  },
  {
    id: "devtools",
    title: "DevTools",
    text: "DevTools recordings contain anonymous identifiers and metadata. Replay rebuilds run state from events.",
  },
] as const;

const knowledgeProvider: RetrievalProvider = {
  retrieve({ query }) {
    const terms = query.toLowerCase().match(/[a-z]+/g) ?? [];
    return knowledge
      .map(({ id, title, text }) => {
        const words = new Set(
          `${title} ${text}`.toLowerCase().match(/[a-z]+/g),
        );
        return {
          id,
          text,
          score: terms.filter((term) => words.has(term)).length,
          source: {
            path: `docs/${id}`,
            headingPath: [title],
            startLine: 1,
            endLine: 1,
          },
        };
      })
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score);
  },
};

export function KnowledgeDemo({ recorder }: RecorderProps) {
  const [query, setQuery] = useState("streaming reconnect");
  const { search, state, passages } = useKnowledgeSearch(knowledgeProvider);
  async function retrieve() {
    try {
      const results = await search({ query, limit: 3 });
      recorder.recordRetrieval(results, []);
    } catch {
      // The hook displays failed and cancelled requests.
    }
  }
  return (
    <section aria-labelledby="knowledge-demo-title">
      <h2 id="knowledge-demo-title">Find supporting evidence</h2>
      <p className="scenario-description">
        Search three local documentation excerpts. Each result links to its
        guide.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void retrieve();
        }}
      >
        <div className="scenario-fields">
          <TextField
            label="Search query"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <button
          type="submit"
          className="button button-primary"
          disabled={!query.trim() || state.status === "loading"}
        >
          Find passages
        </button>
      </form>
      {state.status === "completed" && (
        <p role="status" className="scenario-note">
          {passages.length
            ? `${passages.length} matching excerpts`
            : "No matching excerpts."}
        </p>
      )}
      {state.status === "failed" && (
        <p role="status" className="scenario-note">
          Search failed. Try again.
        </p>
      )}
      <ul>
        {passages.map((passage) => (
          <li key={passage.id} className="scenario-result">
            <h3>
              <Link className="text-link" href={`/docs/${passage.id}`}>
                {passage.source.headingPath[0]}
              </Link>
            </h3>
            <p>{passage.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface WorkflowState {
  readonly sources: number;
  readonly policy: string;
}

export function WorkflowDemo({ recorder }: RecorderProps) {
  const scope = useId();
  const [status, setStatus] = useState("Ready to run.");
  const [steps, setSteps] = useState<string[]>([]);
  const [simulateFailure, setSimulateFailure] = useState(false);
  const busy = useRef(false);
  const runCount = useRef(0);
  const [workflow] = useState(() =>
    createWorkflowRunner<WorkflowState>(
      {
        id: "review-workflow",
        start: "collect",
        steps: {
          collect: createParallelStep<
            WorkflowState,
            { sources: () => Promise<number>; policy: () => Promise<string> }
          >(
            {
              sources: async () => 2,
              policy: async () => "Review required",
            },
            (_state, evidence) => ({
              type: "next",
              step: "checkpoint",
              state: evidence,
            }),
          ),
          checkpoint: (state) => ({ type: "pause", resumeAt: "finish", state }),
          finish: (state, { resumeInput }) => {
            if (resumeInput === "fail")
              throw new Error("Simulated step failure.");
            return { type: "complete", state };
          },
        },
      },
      {
        onEvent(event) {
          recorder.recordWorkflow(event);
          if ("stepId" in event && event.type === "step.completed")
            setSteps((previous) => [...previous, event.stepId]);
        },
      },
    ),
  );

  async function advance(resume: boolean) {
    if (busy.current) return;
    busy.current = true;
    if (!resume) {
      runCount.current++;
      setSteps([]);
    }
    const id = `demo-review-${scope}-${runCount.current}`;
    setStatus("Running…");
    try {
      const run = resume
        ? await workflow.resume(id, {
            resumeInput: simulateFailure ? "fail" : undefined,
          })
        : await workflow.run(id, { sources: 0, policy: "" });
      setStatus(
        run.status === "paused"
          ? `Checkpoint saved. ${run.state.sources} sources collected.`
          : "Workflow completed.",
      );
    } catch {
      setSimulateFailure(false);
      setStatus(
        resume
          ? "Workflow failed. Resume again to retry the final step."
          : "Workflow failed.",
      );
    } finally {
      busy.current = false;
    }
  }

  return (
    <section aria-labelledby="workflow-demo-title">
      <h2 id="workflow-demo-title">Checkpoint a workflow</h2>
      <p className="scenario-description">
        Collect evidence in parallel, pause at a checkpoint, and resume the last
        step.
      </p>
      <CheckboxField
        label="Simulate a failure on resume"
        checked={simulateFailure}
        onChange={(event) => setSimulateFailure(event.target.checked)}
      />
      <div className="scenario-actions">
        <button
          type="button"
          className="button button-primary"
          disabled={status === "Running…"}
          onClick={() => void advance(false)}
        >
          Run workflow
        </button>
        <button
          type="button"
          className="button button-secondary"
          disabled={
            !status.startsWith("Checkpoint saved") &&
            !status.startsWith("Workflow failed. Resume")
          }
          onClick={() => void advance(true)}
        >
          Resume workflow
        </button>
      </div>
      <p role="status" className="scenario-output">
        {status}
      </p>
      {steps.length > 0 && (
        <ul>
          {steps.map((step) => (
            <li key={step}>
              <code>{step}</code> completed
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function StateDemo({ recorder }: RecorderProps) {
  const scope = useId();
  const [store] = useState(() => createStateStore({ status: "Draft" }));
  const [optimistic, setOptimistic] = useState(false);
  const state = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getInitialSnapshot,
  );
  const transaction = useRef<StateTransaction | undefined>(undefined);
  const count = useRef(0);

  useEffect(
    () =>
      store.subscribe((snapshot, previous) =>
        recorder.recordStateChange(previous, snapshot),
      ),
    [recorder, store],
  );

  function start() {
    if (transaction.current) return;
    count.current++;
    transaction.current = store.beginTransaction({ status: "Published" });
    setOptimistic(true);
    recorder.recordTransaction(`demo-${scope}-${count.current}`, "started");
  }

  function settle(commit: boolean) {
    if (!transaction.current) return;
    if (commit) transaction.current.commit();
    else transaction.current.rollback();
    transaction.current = undefined;
    setOptimistic(false);
    recorder.recordTransaction(
      `demo-${scope}-${count.current}`,
      commit ? "committed" : "rolled-back",
    );
  }

  return (
    <section aria-labelledby="state-demo-title">
      <h2 id="state-demo-title">Try an optimistic update</h2>
      <p className="scenario-description">
        Publish locally, then confirm the change or roll it back to the saved
        snapshot.
      </p>
      <p role="status" className="scenario-output">
        Visible: {state.status} · Saved: {store.getConfirmedSnapshot().status}
      </p>
      <div className="scenario-actions">
        <button
          type="button"
          className="button button-primary"
          disabled={state.status === "Published"}
          onClick={start}
        >
          Publish optimistically
        </button>
        <button
          type="button"
          className="button button-secondary"
          disabled={!optimistic}
          onClick={() => settle(true)}
        >
          Confirm
        </button>
        <button
          type="button"
          className="button button-secondary"
          disabled={!optimistic}
          onClick={() => settle(false)}
        >
          Roll back
        </button>
      </div>
    </section>
  );
}
