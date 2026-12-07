"use client";

import {
  Activity,
  ArrowRight,
  AudioLines,
  BookOpen,
  Boxes,
  Layers3,
  Lightbulb,
  Play,
  ShieldCheck,
  Workflow,
  RotateCcw,
  Wrench,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import {
  createDevToolsRecorder,
  exportRecording,
  importRecording,
  type DevToolsRecording,
} from "@react-agent-runtime/devtools";
import {
  DevToolsPanel,
  type DevToolsControlsProps,
} from "@react-agent-runtime/devtools/react";
import { AgentDemo } from "../agent-demo";
import { GenerativeUiDemo } from "../generative-ui-demo";
import { Dropdown, FileField, Slider } from "./controls";
import { MultiAgentDemo } from "./multi-agent-demo";
import { ComponentRegistryDemo, ToolRegistryDemo } from "./registry-demos";
import {
  ApprovalDemo,
  KnowledgeDemo,
  StateDemo,
  StreamingDemo,
  WorkflowDemo,
} from "./scenarios";

const scenarios = [
  {
    id: "agent",
    title: "Agent run",
    icon: Play,
    docs: "/docs/quickstart",
    try: "Run the mock agent once, then move the replay slider back to the first event.",
    watch:
      "The timeline shows when the run started, began executing, and completed. The reply in this demo is fixed.",
  },
  {
    id: "streaming",
    title: "Streaming",
    icon: AudioLines,
    docs: "/docs/streaming",
    try: "Choose Detailed, start the stream, and cancel it while text is still arriving.",
    watch:
      "Any text that already arrived stays visible. DevTools records the cancellation.",
  },
  {
    id: "generative-ui",
    title: "Generative UI",
    icon: Layers3,
    docs: "/docs/generative-ui",
    try: "Apply the mock update, then reset the demo to compare both states.",
    watch:
      "Only the API latency card changes. This example applies a local UI update directly, so it doesn’t create a run in DevTools.",
  },
  {
    id: "components",
    title: "Component registry",
    icon: Boxes,
    docs: "/docs/generative-ui",
    try: "Register the component, render the preview, and change the JSON tone to warning.",
    watch:
      "The named component renders only after its props pass the host’s schema. Try an unsupported tone to see validation reject it.",
  },
  {
    id: "tools",
    title: "Tool registry",
    icon: Wrench,
    docs: "/docs/tools",
    try: "Choose Count words, register the tool, and run it with the sample JSON.",
    watch:
      "The registry validates input before calling the handler. Try sending a number instead of text, then inspect the failure in DevTools.",
  },
  {
    id: "approvals",
    title: "Approvals",
    icon: ShieldCheck,
    docs: "/docs/approvals",
    try: "Request approval for a draft. Reject it once, then try again and approve it.",
    watch:
      "Approval saves the draft locally. Rejection stops the action. Both decisions appear in the timeline.",
  },
  {
    id: "retrieval",
    title: "Knowledge",
    icon: BookOpen,
    docs: "/docs/retrieval",
    try: "Search for “streaming reconnect”, then try a different query like “authorization”.",
    watch:
      "Open a matching guide to check the source. DevTools records how many excerpts the search returned.",
  },
  {
    id: "workflow",
    title: "Workflow",
    icon: Workflow,
    docs: "/docs/workflows",
    try: "Run the workflow, enable the failure option, and resume twice.",
    watch:
      "The first resume fails on the last step. The next resumes from the checkpoint without collecting evidence again.",
  },
  {
    id: "handoff",
    title: "Multi-agent workflow",
    icon: Workflow,
    docs: "/docs/workflows",
    try: "Enter a task, choose a reviewer provider, and run both agents.",
    watch:
      "The writer’s result becomes the reviewer’s input. DevTools records two separate agent runs and the surrounding workflow events.",
  },
  {
    id: "state",
    title: "Optimistic state",
    icon: RotateCcw,
    docs: "/docs/runtime",
    try: "Publish optimistically, roll back, then publish again and confirm.",
    watch:
      "Visible and saved values differ while the change is pending. They match after you confirm or roll back.",
  },
  {
    id: "replay",
    title: "Recordings",
    icon: Activity,
    docs: "/docs/devtools",
    try: "Run a demo, export its timeline, then import that JSON file here.",
    watch:
      "Scrubbing an imported recording reconstructs earlier run states without executing the agent or its tools again.",
  },
] as const;

type Scenario = (typeof scenarios)[number];

const scenarioOptions = scenarios.map(({ id, title }) => ({
  value: id,
  label: title,
}));

function TimelineControls({
  runs,
  runId,
  position,
  total,
  onRunChange,
  onPositionChange,
}: DevToolsControlsProps) {
  return (
    <>
      <p className="play-timeline-hint">
        {total
          ? "Filter by run or move the replay slider to inspect an earlier point in the timeline. Choose Live to follow new events when viewing the live recorder."
          : "Start with Agent run or Streaming to record events. Replay becomes available once there’s something in the timeline."}
      </p>
      <div className="play-timeline-controls">
        <Dropdown
          label="Run"
          options={[
            { value: "", label: "All runs" },
            ...runs.map((id) => ({ value: id, label: id })),
          ]}
          value={runId}
          onChange={onRunChange}
        />
        <Slider
          label="Replay position"
          max={total}
          value={position}
          onChange={onPositionChange}
        />
      </div>
    </>
  );
}

export function Playground() {
  const [scenario, selectScenario] = useState<Scenario>(scenarios[0]);
  const [recorder] = useState(createDevToolsRecorder);
  const [loaded, setLoaded] = useState<DevToolsRecording>();
  const [fileStatus, setFileStatus] = useState("");
  const reducedMotion = useReducedMotion();

  function saveRecording() {
    const content = exportRecording(recorder.getSnapshot());
    const url = URL.createObjectURL(
      new Blob([content], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "agent-runtime-recording.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 500);
    setFileStatus("Recording exported.");
  }

  return (
    <div className="shell playground-shell">
      <header className="playground-intro">
        <p className="eyebrow">
          <span className="signal-dot" /> NO API KEY REQUIRED
        </p>
        <h1>Runtime playground</h1>
        <p>
          Choose a scenario to try the runtime with local demo data. Start with
          <strong> Agent run</strong>, then use DevTools to see the events it
          records.
        </p>
      </header>
      <div className="playground-grid">
        <div className="scenario-picker">
          <Dropdown
            label="Choose a scenario"
            value={scenario.id}
            options={scenarioOptions}
            onChange={(id) => {
              const next = scenarios.find((item) => item.id === id);
              if (next) selectScenario(next);
            }}
          />
        </div>
        <nav className="scenario-nav" aria-label="Playground scenarios">
          {scenarios.map((item) => {
            const { id, title, icon: Icon } = item;
            return (
              <button
                type="button"
                key={id}
                aria-pressed={scenario.id === id}
                onClick={() => selectScenario(item)}
              >
                <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
                {title}
              </button>
            );
          })}
        </nav>
        <div className="playground-workspace">
          <div className="scenario-panel">
            <div className="scenario-layout">
              <motion.div
                className="scenario-content"
                key={scenario.id}
                initial={reducedMotion ? false : { opacity: 0.4, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: reducedMotion ? 0 : 0.23 }}
              >
                {scenario.id === "agent" && <AgentDemo recorder={recorder} />}
                {scenario.id === "streaming" && (
                  <StreamingDemo recorder={recorder} />
                )}
                {scenario.id === "generative-ui" && <GenerativeUiDemo />}
                {scenario.id === "components" && <ComponentRegistryDemo />}
                {scenario.id === "tools" && (
                  <ToolRegistryDemo recorder={recorder} />
                )}
                {scenario.id === "approvals" && (
                  <ApprovalDemo recorder={recorder} />
                )}
                {scenario.id === "retrieval" && (
                  <KnowledgeDemo recorder={recorder} />
                )}
                {scenario.id === "workflow" && (
                  <WorkflowDemo recorder={recorder} />
                )}
                {scenario.id === "handoff" && (
                  <MultiAgentDemo recorder={recorder} />
                )}
                {scenario.id === "state" && <StateDemo recorder={recorder} />}
                {scenario.id === "replay" && (
                  <section aria-labelledby="recording-title">
                    <h2 id="recording-title">Recordings</h2>
                    <p className="scenario-description">
                      Run a scenario to capture a redacted timeline. Export it
                      as JSON or open a supported recording to replay it.
                    </p>
                    <div className="scenario-actions">
                      <button
                        type="button"
                        className="button button-primary"
                        onClick={saveRecording}
                      >
                        Export live recording
                      </button>
                      {loaded && (
                        <button
                          type="button"
                          className="button button-secondary"
                          onClick={() => {
                            setLoaded(undefined);
                            setFileStatus("Showing live recorder.");
                          }}
                        >
                          Return to live recorder
                        </button>
                      )}
                    </div>
                    <div className="scenario-fields">
                      <FileField
                        label="Import a recording"
                        accept=".json,application/json"
                        onChange={async (event) => {
                          const input = event.currentTarget;
                          const file = input.files?.[0];
                          if (!file) return;
                          try {
                            if (file.size > 4_000_000)
                              throw new Error("Recording is too large.");
                            setLoaded(importRecording(await file.text()));
                            setFileStatus("Recording loaded.");
                          } catch {
                            setFileStatus(
                              "Unable to open this recording. Choose a valid DevTools JSON export.",
                            );
                          }
                          input.value = "";
                        }}
                      />
                    </div>
                    <p role="status" className="scenario-note">
                      {fileStatus}
                    </p>
                  </section>
                )}
              </motion.div>
              <aside
                className="scenario-help"
                aria-label={`${scenario.title} walkthrough`}
              >
                <dl>
                  <div>
                    <dt>
                      <Lightbulb size={16} aria-hidden="true" /> Try this
                    </dt>
                    <dd>{scenario.try}</dd>
                  </div>
                  <div>
                    <dt>What to watch</dt>
                    <dd>{scenario.watch}</dd>
                  </div>
                </dl>
              </aside>
            </div>
            <div className="scenario-footer">
              <Link href={scenario.docs} className="action-link">
                <span>Read the {scenario.title.toLowerCase()} guide</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </div>
          {loaded && scenario.id === "replay" ? (
            <DevToolsPanel
              recording={loaded}
              className="devtools-display"
              renderControls={TimelineControls}
            />
          ) : (
            <DevToolsPanel
              recorder={recorder}
              className="devtools-display"
              renderControls={TimelineControls}
            />
          )}
        </div>
      </div>
    </div>
  );
}
