import type {
  WorkflowCheckpoint,
  WorkflowCheckpointStore,
  WorkflowIdentity,
} from "./contracts.js";

export function createMemoryCheckpointStore<
  State,
>(): WorkflowCheckpointStore<State> {
  const checkpoints = new Map<string, WorkflowCheckpoint<State>>();
  const key = ({ workflowId, runId }: WorkflowIdentity) =>
    JSON.stringify([workflowId, runId]);

  return {
    load(identity) {
      const checkpoint = checkpoints.get(key(identity));
      return checkpoint === undefined ? undefined : structuredClone(checkpoint);
    },

    save(checkpoint) {
      checkpoints.set(key(checkpoint), structuredClone(checkpoint));
    },
  };
}
