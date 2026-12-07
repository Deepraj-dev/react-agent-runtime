import { abortable } from "./abortable.js";
import { createMemoryCheckpointStore } from "./checkpoints.js";
import { WorkflowError } from "./contracts.js";
import type {
  WorkflowCheckpoint,
  WorkflowDefinition,
  WorkflowEvent,
  WorkflowIdentity,
  WorkflowResumeOptions,
  WorkflowRunnerOptions,
  WorkflowRunOptions,
} from "./contracts.js";

export function createWorkflowRunner<State>(
  definition: WorkflowDefinition<State>,
  options: WorkflowRunnerOptions<State> = {},
) {
  const { id: workflowId, start, maxSteps = 100 } = definition;
  const steps = new Map(Object.entries(definition.steps));
  const store = options.checkpoints ?? createMemoryCheckpointStore<State>();
  const active = new Set<string>();

  if (
    !workflowId.trim() ||
    !steps.has(start) ||
    !Number.isSafeInteger(maxSteps) ||
    maxSteps < 1
  ) {
    throw new WorkflowError(
      "configuration",
      "Workflow requires a name, registered starting step, and positive step budget.",
    );
  }

  function emit(event: WorkflowEvent): void {
    try {
      const delivery = options.onEvent?.(Object.freeze(event));
      if (delivery) void Promise.resolve(delivery).catch(() => {});
    } catch {
      // An observer cannot interrupt workflow execution.
    }
  }

  function id(runId: string): WorkflowIdentity {
    if (!runId.trim())
      throw new WorkflowError("configuration", "Workflow run ID is required.");
    return { workflowId, runId };
  }

  async function inspect(
    runId: string,
  ): Promise<WorkflowCheckpoint<State> | undefined> {
    const identity = id(runId);
    const checkpoint = await store.load(identity);
    if (checkpoint === undefined) return undefined;

    if (
      checkpoint.workflowId !== workflowId ||
      checkpoint.runId !== runId ||
      !Number.isSafeInteger(checkpoint.completedSteps) ||
      checkpoint.completedSteps < 0 ||
      (checkpoint.status !== "completed" &&
        ((checkpoint.status !== "ready" && checkpoint.status !== "paused") ||
          !steps.has(checkpoint.nextStep)))
    ) {
      throw new WorkflowError(
        "invalid-checkpoint",
        "Checkpoint does not match the workflow.",
      );
    }
    return structuredClone(checkpoint);
  }

  async function withinRun(
    runId: string,
    signal: AbortSignal,
    execute: (identity: WorkflowIdentity) => Promise<WorkflowCheckpoint<State>>,
  ): Promise<WorkflowCheckpoint<State>> {
    const identity = id(runId);
    signal.throwIfAborted();
    if (active.has(runId))
      throw new WorkflowError(
        "busy",
        "This workflow run is already executing.",
      );

    active.add(runId);
    try {
      return await execute(identity);
    } finally {
      active.delete(runId);
    }
  }

  async function advance(
    identity: WorkflowIdentity,
    initial: WorkflowCheckpoint<State>,
    signal: AbortSignal,
    resumed: boolean,
    resumeInput?: unknown,
  ): Promise<WorkflowCheckpoint<State>> {
    let checkpoint = initial;
    emit({ ...identity, type: "workflow.started", resumed });

    try {
      while (checkpoint.status !== "completed") {
        signal.throwIfAborted();
        if (checkpoint.completedSteps >= maxSteps) {
          throw new WorkflowError(
            "budget-exceeded",
            "Workflow exhausted its step budget.",
          );
        }

        const stepId = checkpoint.nextStep;
        const stepNumber = checkpoint.completedSteps + 1;
        const step = steps.get(stepId);
        if (!step)
          throw new WorkflowError(
            "configuration",
            "Workflow selected an unknown step.",
          );

        const context = Object.freeze({
          ...identity,
          stepId,
          stepNumber,
          signal,
          ...(resumeInput === undefined ? {} : { resumeInput }),
        });
        resumeInput = undefined;
        const state = structuredClone(checkpoint.state);
        emit({ ...identity, stepId, stepNumber, type: "step.started" });
        const decision = await abortable(signal, async () =>
          step(state, context),
        );
        signal.throwIfAborted();

        const completed = {
          ...identity,
          state: structuredClone(decision.state),
          completedSteps: stepNumber,
        };
        if (decision.type === "complete") {
          checkpoint = { ...completed, status: "completed" };
        } else if (decision.type === "next" || decision.type === "pause") {
          const nextStep =
            decision.type === "pause" ? decision.resumeAt : decision.step;
          if (!steps.has(nextStep))
            throw new WorkflowError(
              "configuration",
              "Workflow selected an unknown transition.",
            );
          checkpoint = {
            ...completed,
            nextStep,
            status: decision.type === "pause" ? "paused" : "ready",
          };
        } else {
          throw new WorkflowError(
            "configuration",
            "Workflow step returned an invalid transition.",
          );
        }

        await store.save(structuredClone(checkpoint));
        emit({ ...identity, stepId, stepNumber, type: "step.completed" });

        if (checkpoint.status !== "ready") {
          emit({
            ...identity,
            type:
              checkpoint.status === "paused"
                ? "workflow.paused"
                : "workflow.completed",
          });
          return checkpoint;
        }
      }

      return checkpoint;
    } catch (error) {
      emit({
        ...identity,
        type: signal.aborted ? "workflow.cancelled" : "workflow.failed",
      });
      signal.throwIfAborted();
      throw error;
    }
  }

  return {
    inspect,
    async run(
      runId: string,
      state: State,
      { signal = new AbortController().signal }: WorkflowRunOptions = {},
    ) {
      return withinRun(runId, signal, async (identity) => {
        const initialState = structuredClone(state);
        if (await inspect(runId))
          throw new WorkflowError(
            "already-exists",
            "Workflow run already exists.",
          );
        signal.throwIfAborted();
        const initial: WorkflowCheckpoint<State> = {
          ...identity,
          status: "ready",
          nextStep: start,
          completedSteps: 0,
          state: initialState,
        };
        await store.save(structuredClone(initial));
        return advance(identity, initial, signal, false);
      });
    },
    async resume(
      runId: string,
      {
        signal = new AbortController().signal,
        resumeInput,
      }: WorkflowResumeOptions = {},
    ) {
      return withinRun(runId, signal, async (identity) => {
        const checkpoint = await inspect(runId);
        signal.throwIfAborted();
        if (!checkpoint)
          throw new WorkflowError("not-found", "Workflow run was not found.");
        if (checkpoint.status === "completed") return checkpoint;
        return advance(identity, checkpoint, signal, true, resumeInput);
      });
    },
  };
}
