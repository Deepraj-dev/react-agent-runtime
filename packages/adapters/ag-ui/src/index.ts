import { EventType } from "@ag-ui/core";
import { EventSchema, RunAgentInputSchema } from "@ag-ui/core/schemas";
import type { RunEvent } from "@react-agent-runtime/core";
import type { RunStore } from "@react-agent-runtime/state";
import {
  StreamInterruptedError,
  StreamProtocolError,
} from "@react-agent-runtime/streaming";
import jsonPatch from "fast-json-patch";
import { z } from "zod";

const json = z.json();
type Json = z.infer<typeof json>;
export type AgUiEvent = z.output<typeof EventSchema>;
export type AgUiInput = z.output<typeof RunAgentInputSchema>;

export interface AgUiRunOptions {
  readonly agentId: string;
  readonly threadId: string;
  readonly runId: string;
  readonly signal?: AbortSignal;
  readonly store?: Pick<RunStore, "applyEvent">;
}

export interface AgUiRunFrame {
  readonly event: AgUiEvent;
  readonly state?: Json;
  readonly terminal: boolean;
}

export function decodeAgUiEvent(input: unknown): AgUiEvent {
  const result = EventSchema.safeParse(input);
  if (!result.success) throw new StreamProtocolError("Invalid AG-UI event.");
  return result.data;
}

export function decodeAgUiInput(input: unknown): AgUiInput {
  const result = RunAgentInputSchema.safeParse(input);
  if (!result.success)
    throw new StreamProtocolError("Invalid AG-UI run input.");
  return result.data;
}

function checkPointer(pointer: string): void {
  if (
    (pointer !== "" && !pointer.startsWith("/")) ||
    pointer
      .split("/")
      .some(
        (part) =>
          part === "__proto__" ||
          part === "constructor" ||
          part === "prototype",
      )
  )
    throw new StreamProtocolError("Invalid AG-UI state pointer.");
}

function updateState(
  state: Json | undefined,
  event: AgUiEvent,
): Json | undefined {
  if (event.subagentRunId !== undefined) return state;
  if (event.type === EventType.STATE_SNAPSHOT) {
    const snapshot = json.safeParse(event.snapshot);
    if (!snapshot.success)
      throw new StreamProtocolError("Invalid AG-UI state snapshot.");
    return snapshot.data;
  }
  if (event.type !== EventType.STATE_DELTA) return state;
  if (state === undefined)
    throw new StreamProtocolError(
      "An AG-UI state delta requires an initial snapshot.",
    );

  try {
    const patch = event.delta.map((operation) => {
      checkPointer(operation.path);
      if (operation.op === "move" || operation.op === "copy")
        checkPointer(operation.from);
      if (
        operation.op === "add" ||
        operation.op === "replace" ||
        operation.op === "test"
      )
        return { ...operation, value: json.parse(operation.value) };
      return operation;
    });
    return json.parse(
      jsonPatch.applyPatch(state, patch, true, false, true).newDocument,
    );
  } catch {
    throw new StreamProtocolError("Invalid AG-UI state delta.");
  }
}

async function* readAbortable(
  events: AsyncIterable<unknown>,
  signal: AbortSignal,
): AsyncGenerator<unknown> {
  const iterator = events[Symbol.asyncIterator]();
  let done = false;
  try {
    while (!done) {
      signal.throwIfAborted();
      const next = await new Promise<IteratorResult<unknown>>(
        (resolve, reject) => {
          const onAbort = () => reject(signal.reason);
          signal.addEventListener("abort", onAbort, { once: true });
          void Promise.resolve()
            .then(() => {
              signal.throwIfAborted();
              return iterator.next();
            })
            .then(resolve, reject)
            .finally(() => signal.removeEventListener("abort", onAbort));
        },
      );
      signal.throwIfAborted();
      done = next.done === true;
      if (!done) yield next.value;
    }
  } finally {
    if (!done) {
      const close = Promise.resolve().then(() => iterator.return?.());
      if (signal.aborted) void close.catch(() => {});
      else await close;
    }
  }
}

export async function* readAgUiRun(
  events: AsyncIterable<unknown>,
  { agentId, threadId, runId, signal, store }: AgUiRunOptions,
): AsyncGenerator<AgUiRunFrame> {
  let started = false;
  let sequence = 0;
  let state: Json | undefined;
  const identity = { agentId, runId, sessionId: threadId };

  function publish(type: RunEvent["type"]): void {
    if (store && !store.applyEvent({ ...identity, type, sequence: ++sequence }))
      throw new StreamProtocolError(
        "The run store rejected an AG-UI lifecycle transition.",
      );
  }

  function start(): void {
    started = true;
    publish("run.initializing");
    publish("run.running");
  }

  signal?.throwIfAborted();
  for await (const value of signal ? readAbortable(events, signal) : events) {
    signal?.throwIfAborted();
    const event = decodeAgUiEvent(value);
    if (
      (event.type === EventType.RUN_STARTED ||
        event.type === EventType.RUN_FINISHED) &&
      (event.threadId !== threadId || event.runId !== runId)
    ) {
      throw new StreamProtocolError("The AG-UI event belongs to another run.");
    }

    if (
      event.type === EventType.RUN_STARTED ||
      (!started && event.type === EventType.RUN_ERROR)
    ) {
      if (started)
        throw new StreamProtocolError("The AG-UI run started twice.");
      start();
    }
    if (!started)
      throw new StreamProtocolError("The AG-UI run has not started.");

    const terminal =
      event.type === EventType.RUN_FINISHED ||
      event.type === EventType.RUN_ERROR;
    if (event.type === EventType.RUN_ERROR) publish("run.failed");
    if (event.type === EventType.RUN_FINISHED) {
      if (event.outcome?.type === "cancelled") publish("run.cancelled");
      else if (event.outcome?.type !== "interrupt") publish("run.completed");
    }
    state = updateState(state, event);
    yield {
      event,
      terminal,
      ...(state === undefined ? {} : { state: structuredClone(state) }),
    };
    if (terminal) return;
  }

  signal?.throwIfAborted();
  throw new StreamInterruptedError(
    "The AG-UI stream ended before a terminal event.",
  );
}
