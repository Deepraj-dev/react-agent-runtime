"use client";

import {
  Profiler,
  useId,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";
import { replayRecording } from "./recording.js";
import type { DevToolsRecording, TimelineEntry } from "./recording.js";
import type { DevToolsRecorder } from "./recorder.js";

const empty = Object.freeze({
  version: 1 as const,
  entries: Object.freeze([]),
  truncated: false,
});
const unsubscribe = () => {};
const subscribeToStatic = () => unsubscribe;

type PanelSource =
  | {
      readonly recorder: Pick<DevToolsRecorder, "subscribe" | "getSnapshot">;
      readonly recording?: never;
    }
  | { readonly recording: DevToolsRecording; readonly recorder?: never };

export interface DevToolsControlsProps {
  readonly runs: readonly string[];
  readonly runId: string;
  readonly position: number;
  readonly total: number;
  readonly onRunChange: (runId: string) => void;
  readonly onPositionChange: (position: number) => void;
}

const timestamp = (value: number) => `${value.toFixed(1)} ms`;

function label(entry: TimelineEntry): string {
  switch (entry.kind) {
    case "metric":
      return `${entry.name} · ${entry.value}`;
    case "tool":
      return `${entry.event} · ${entry.toolId}${entry.code ? ` · ${entry.code}` : ""}${entry.durationMs === undefined ? "" : ` · ${timestamp(entry.durationMs)}`}`;
    case "workflow":
      return `${entry.event} · ${entry.workflowId}${entry.stepNumber === undefined ? "" : ` · step ${entry.stepNumber}`}`;
    case "approval":
      return `${entry.event} · ${entry.approvalId}${entry.outcome ? ` · ${entry.outcome}` : ""}`;
    case "transaction":
      return `transaction.${entry.event} · ${entry.transactionId}`;
    case "run":
      return entry.event;
  }
}

function RunDetails({
  entries,
}: {
  readonly entries: readonly TimelineEntry[];
}) {
  const opened = entries.find(
    (item) => item.kind === "run" && item.event === "run.initializing",
  );
  const running = entries.find(
    (item) => item.kind === "run" && item.event === "run.running",
  );
  const ended = entries.find(
    (item) =>
      item.kind === "run" &&
      item.event !== "run.initializing" &&
      item.event !== "run.running",
  );
  const firstChunk = entries.find(
    (item) => item.kind === "metric" && item.name === "stream-characters",
  );
  const totals = new Map<string, number>();
  for (const entry of entries) {
    if (entry.kind !== "metric") continue;
    if (
      entry.name === "estimated-usd" ||
      entry.name === "input-tokens" ||
      entry.name === "output-tokens" ||
      entry.name === "total-tokens"
    )
      totals.set(entry.name, (totals.get(entry.name) ?? 0) + entry.value);
  }
  return (
    <dl>
      {opened && running && (
        <>
          <dt>Startup</dt>
          <dd>{timestamp(running.atMs - opened.atMs)}</dd>
        </>
      )}
      {opened && ended && (
        <>
          <dt>Duration</dt>
          <dd>{timestamp(ended.atMs - opened.atMs)}</dd>
        </>
      )}
      {opened && firstChunk && (
        <>
          <dt>First text chunk</dt>
          <dd>{timestamp(firstChunk.atMs - opened.atMs)}</dd>
        </>
      )}
      {[...totals].map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{name === "estimated-usd" ? `$${value.toFixed(6)}` : value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function DevToolsPanel({
  recorder,
  recording,
  className,
  renderControls,
}: PanelSource & {
  readonly className?: string;
  readonly renderControls?: (props: DevToolsControlsProps) => ReactNode;
}) {
  const heading = useId();
  const source = recorder ?? recording;
  const [selection, setSelection] = useState({
    source,
    through: null as number | null,
    runId: "",
  });
  if (selection.source !== source) {
    setSelection({ source, through: null, runId: "" });
  }
  const { through, runId } = selection;
  const current = useSyncExternalStore(
    recorder?.subscribe ?? subscribeToStatic,
    recorder?.getSnapshot ?? (() => recording ?? empty),
    () => recording ?? empty,
  );
  const last = current.entries.length;
  const position = through === null ? last : Math.min(through, last);
  const projected = useMemo(
    () => replayRecording(current, position),
    [current, position],
  );
  const runs = useMemo(
    () => [
      ...new Set(
        current.entries.flatMap(({ runId }) => (runId ? [runId] : [])),
      ),
    ],
    [current],
  );
  const shown = current.entries
    .slice(0, position)
    .filter((item) => !runId || item.runId === runId);
  const rows = shown.slice(-100);
  const onRunChange = (id: string) =>
    setSelection((previous) => ({ ...previous, runId: id }));
  const onPositionChange = (index: number) =>
    setSelection((previous) => ({ ...previous, through: index }));
  return (
    <section className={className} aria-labelledby={heading}>
      <h2 id={heading}>Agent DevTools</h2>
      {renderControls ? (
        renderControls({
          runs,
          runId,
          position,
          total: last,
          onRunChange,
          onPositionChange,
        })
      ) : (
        <>
          <label>
            Run{" "}
            <select
              value={runId}
              onChange={(event) => onRunChange(event.target.value)}
            >
              <option value="">All runs</option>
              {runs.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </label>
          <label>
            {" "}
            Replay position{" "}
            <input
              type="range"
              min="0"
              max={last}
              value={position}
              disabled={last === 0}
              onChange={(event) => onPositionChange(event.target.valueAsNumber)}
            />
          </label>
        </>
      )}
      <output>
        {position} of {last}
      </output>{" "}
      {recorder && (
        <button
          type="button"
          onClick={() => setSelection({ ...selection, through: null })}
          disabled={through === null}
        >
          Live
        </button>
      )}
      {current.truncated && <p role="status">Recording limit reached.</p>}
      {runId && <RunDetails entries={shown} />}
      <h3>Run state</h3>
      <ul>
        {Object.values(projected.runs)
          .filter((run) => run && (!runId || run.runId === runId))
          .map((run) =>
            run ? (
              <li key={run.runId}>
                {run.runId} · {run.agentId} · {run.status}
              </li>
            ) : null,
          )}
      </ul>
      <h3>Timeline</h3>
      {shown.length > rows.length && (
        <p>Showing the last {rows.length} events at this position.</p>
      )}
      {shown.length === 0 ? (
        <p>No events at this position.</p>
      ) : (
        <ol start={shown.length - rows.length + 1}>
          {rows.map((entry) => (
            <li key={entry.index}>
              {timestamp(entry.atMs)} {label(entry)}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function DevToolsProfiler({
  recorder,
  runId,
  children,
}: {
  readonly recorder: Pick<DevToolsRecorder, "recordMetric">;
  readonly runId?: string;
  readonly children: ReactNode;
}) {
  return (
    <Profiler
      id="agent-view"
      onRender={(_id, _phase, actualDuration) =>
        recorder.recordMetric("render-ms", actualDuration, runId)
      }
    >
      {children}
    </Profiler>
  );
}
