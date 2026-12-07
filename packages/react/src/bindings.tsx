import { selectRun } from "@react-agent-runtime/state";
import type { RunSnapshot, RunState } from "@react-agent-runtime/state";
import type {
  AgentRun,
  RunListener,
  RunOptions,
  RunStatus,
} from "@react-agent-runtime/core";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import type { AgentClient } from "./client.js";
import { useRunSelector } from "./selector.js";
import type { RunSelector, SelectionEquality } from "./selector.js";

export interface AgentProviderProps<AgentId extends string, Input, Output> {
  readonly client: AgentClient<AgentId, Input, Output>;
  readonly children?: ReactNode;
}

export interface AgentControls<Input, Output> {
  readonly run: AgentRun<Output> | undefined;
  readonly status: RunStatus | "idle";
  readonly execute: (input: Input, options?: RunOptions) => AgentRun<Output>;
  readonly cancel: () => void;
}

export function createAgentBindings<AgentId extends string, Input, Output>() {
  type Client = AgentClient<AgentId, Input, Output>;
  const Context = createContext<Client | null>(null);

  function AgentProvider({
    client,
    children,
  }: AgentProviderProps<AgentId, Input, Output>) {
    return <Context.Provider value={client}>{children}</Context.Provider>;
  }

  function useAgentClient(): Client {
    const client = useContext(Context);
    if (!client)
      throw new Error("Agent hooks require their matching AgentProvider.");
    return client;
  }

  function useAgentSelector<Selection>(
    selector: RunSelector<Selection>,
    equals: SelectionEquality<Selection> = Object.is,
  ): Selection {
    return useRunSelector(useAgentClient().state, selector, equals);
  }

  function useAgentState(runId: string | undefined): RunSnapshot | undefined {
    const selector = useCallback(
      (state: RunState) =>
        runId === undefined ? undefined : selectRun(state, runId),
      [runId],
    );
    return useAgentSelector(selector);
  }

  function useAgentEvents(listener: RunListener): void {
    const client = useAgentClient();
    useEffect(() => client.subscribe(listener), [client, listener]);
  }

  function useAgent(agentId: AgentId): AgentControls<Input, Output> {
    const client = useAgentClient();
    type Execution = { client: Client; run: AgentRun<Output>; order: number };
    const [latest, setLatest] = useState<Execution>();
    const latestExecution = useRef<Execution | undefined>(undefined);
    const nextOrder = useRef(0);

    const run =
      latest?.client === client && latest.run.agentId === agentId
        ? latest.run
        : undefined;
    const runState = useAgentState(run?.runId);

    const execute = useCallback(
      (input: Input, options?: RunOptions) => {
        const order = ++nextOrder.current;
        const next = client.run(agentId, input, options);

        // The runtime can start another execution through an initialization listener.
        if ((latestExecution.current?.order ?? 0) < order) {
          const execution = { client, run: next, order };
          latestExecution.current = execution;
          setLatest(execution);
        }
        return next;
      },
      [agentId, client],
    );

    const cancel = useCallback(() => {
      const execution = latestExecution.current;
      if (execution?.client === client && execution.run.agentId === agentId) {
        execution.run.cancel();
      }
    }, [agentId, client]);

    return { run, status: runState?.status ?? "idle", execute, cancel };
  }

  return {
    AgentProvider,
    useAgent,
    useAgentClient,
    useAgentEvents,
    useAgentSelector,
    useAgentState,
  };
}
