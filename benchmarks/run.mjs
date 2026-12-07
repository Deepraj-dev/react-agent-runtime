import assert from "node:assert/strict";
import console from "node:console";
import os from "node:os";
import { performance } from "node:perf_hooks";
import process from "node:process";
import { createAgentRuntime, createMockAgent } from "@react-agent-runtime/core";
import { createDevToolsRecorder } from "@react-agent-runtime/devtools";
import { createStateStore } from "@react-agent-runtime/state";
import { readOrderedStream } from "@react-agent-runtime/streaming";
import { createWorkflowRunner } from "@react-agent-runtime/workflow";
import { measureBundles } from "./bundles.mjs";
import { measureReactRenders } from "./react-renders.mjs";

const trials = 7;
const warmups = 2;

function median(sorted) {
  return sorted[Math.floor(sorted.length / 2)];
}

async function measure(name, units, task) {
  const samples = [];
  for (let trial = 0; trial < warmups + trials; trial++) {
    const start = performance.now();
    await task();
    const elapsed = performance.now() - start;
    if (trial >= warmups) samples.push(elapsed);
  }
  samples.sort((a, b) => a - b);
  const medianMs = median(samples);
  return {
    workload: name,
    units,
    medianMs: Number(medianMs.toFixed(2)),
    slowestMs: Number(samples.at(-1).toFixed(2)),
    unitsPerSecond: Math.round((units * 1_000) / medianMs),
  };
}

function updateState(count) {
  const store = createStateStore({ count: 0, unrelated: false });
  let notifications = 0;
  store.subscribeSelector(
    (snapshot) => snapshot.count,
    () => notifications++,
  );
  for (let index = 0; index < count; index++) {
    store.setState((snapshot) => ({ count: snapshot.count + 1 }));
  }
  assert.equal(store.getSnapshot().count, count);
  assert.equal(notifications, count);
}

async function dispatchEvents(count) {
  const runtime = createAgentRuntime({
    agents: { mock: createMockAgent("ok") },
  });
  let events = 0;
  runtime.subscribe(() => {
    events++;
  });
  for (let index = 0; index < count; index++) {
    await runtime.run("mock", null).result;
  }
  assert.equal(events, count * 3);
}

async function executeConcurrentRuns(count) {
  const barrier = Promise.withResolvers();
  let started = 0;
  const runtime = createAgentRuntime({
    agents: {
      mock: {
        async run() {
          started++;
          await barrier.promise;
          return "ok";
        },
      },
    },
  });
  const runs = Array.from({ length: count }, () => runtime.run("mock", null));
  try {
    await Promise.resolve();
    assert.equal(started, count);
  } finally {
    barrier.resolve();
  }
  const results = await Promise.all(runs.map(({ result }) => result));
  assert.equal(new Set(runs.map(({ runId }) => runId)).size, count);
  assert.ok(results.every(({ status }) => status === "completed"));
}

async function orderStream(count) {
  async function* transport() {
    for (let sequence = 1; sequence <= count; sequence += 2) {
      yield { sequence: sequence + 1, text: "fixture" };
      yield { sequence, text: "fixture" };
    }
  }
  let delivered = 0;
  for await (const { sequence } of readOrderedStream(transport, {
    decode: (value) => value,
  })) {
    assert.equal(sequence, ++delivered);
  }
  assert.equal(delivered, count);
}

function workflowFor(count) {
  return createWorkflowRunner({
    id: "benchmark-chain",
    start: "step-1",
    maxSteps: count,
    steps: Object.fromEntries(
      Array.from({ length: count }, (_, index) => {
        const step = index + 1;
        return [
          `step-${step}`,
          (value) =>
            step === count
              ? { type: "complete", state: value + 1 }
              : { type: "next", step: `step-${step + 1}`, state: value + 1 },
        ];
      }),
    ),
  });
}

function retainedRecording(entries) {
  const gc = globalThis.gc;
  assert.ok(gc, "Run the benchmark with Node's --expose-gc flag");

  function sample() {
    gc();
    const before = process.memoryUsage().heapUsed;
    const recorder = createDevToolsRecorder({ maxEntries: entries });
    for (let index = 0; index < entries; index++) {
      recorder.recordMetric("stream-characters", 12, `run-${index % 250}`);
    }
    recorder.stop();
    const recording = recorder.getSnapshot();
    gc();
    const after = process.memoryUsage().heapUsed;
    assert.equal(recording.entries.length, entries);
    return after - before;
  }

  const deltas = [];
  for (let trial = 0; trial < warmups + trials; trial++) {
    const delta = sample();
    if (trial >= warmups) deltas.push(delta);
  }
  return {
    entries,
    medianHeapDeltaBytes: median(deltas.sort((a, b) => a - b)),
  };
}

const timings = [];
timings.push(await measure("State updates", 50_000, () => updateState(50_000)));
timings.push(
  await measure("Lifecycle events delivered", 3_000, () =>
    dispatchEvents(1_000),
  ),
);
timings.push(
  await measure("Concurrent mock runs", 512, () => executeConcurrentRuns(512)),
);
timings.push(
  await measure("Out-of-order stream frames", 20_000, () =>
    orderStream(20_000),
  ),
);
const workflow = workflowFor(750);
let workflowRun = 0;
timings.push(
  await measure("Checkpointed workflow steps", 750, async () => {
    const result = await workflow.run(`trial-${++workflowRun}`, 0);
    assert.equal(result.state, 750);
  }),
);
const memory = retainedRecording(5_000);
const report = {
  environment: {
    node: process.version,
    platform: process.platform,
    architecture: process.arch,
    cpu: os.cpus()[0]?.model,
  },
  trials,
  warmups,
  timings,
  react: await measureReactRenders(250),
  memory,
  bundles: await measureBundles(),
};
if (process.argv.includes("--json")) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(report.environment);
  console.table(report.timings);
  console.table([report.react, report.memory]);
  console.table(report.bundles);
}
