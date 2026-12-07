import { askKnowledge, searchKnowledge } from "@react-agent-runtime/retrieval";
import type {
  KnowledgeAnswerProvider,
  KnowledgeQuestion,
  RetrievalProvider,
  RetrievalRequest,
} from "@react-agent-runtime/retrieval";
import { useCallback, useEffect, useRef, useState } from "react";

const empty = Object.freeze([]);

export type KnowledgeRequestState<Result> =
  | { readonly status: "idle" | "loading" | "cancelled" }
  | { readonly status: "completed"; readonly result: Result }
  | { readonly status: "failed"; readonly error: unknown };

function useKnowledgeRequest<
  Provider,
  Request extends KnowledgeQuestion,
  Result,
>(
  provider: Provider,
  run: (provider: Provider, request: Request) => Promise<Result>,
) {
  type Execution = { provider: Provider; controller: AbortController };
  const active = useRef<Execution | undefined>(undefined);
  const [latest, setLatest] = useState<{
    provider: Provider;
    state: KnowledgeRequestState<Result>;
  }>();

  useEffect(() => {
    setLatest((current) =>
      current?.state.status === "loading" && current.provider !== provider
        ? undefined
        : current,
    );
    return () => {
      const execution = active.current;
      if (execution?.provider === provider) {
        active.current = undefined;
        execution.controller.abort();
      }
    };
  }, [provider]);

  const execute = useCallback(
    async (request: Request): Promise<Result> => {
      const previous = active.current;
      const controller = new AbortController();
      const execution = { provider, controller };
      active.current = execution;
      setLatest({ provider, state: { status: "loading" } });
      previous?.controller.abort();
      const signal = request.signal
        ? AbortSignal.any([request.signal, controller.signal])
        : controller.signal;

      try {
        const result = await run(provider, { ...request, signal });
        signal.throwIfAborted();
        if (active.current === execution)
          setLatest({ provider, state: { status: "completed", result } });
        return result;
      } catch (error) {
        if (active.current === execution) {
          setLatest({
            provider,
            state: signal.aborted
              ? { status: "cancelled" }
              : { status: "failed", error },
          });
        }
        throw error;
      } finally {
        if (active.current === execution) active.current = undefined;
      }
    },
    [provider, run],
  );

  const cancel = useCallback(() => {
    const execution = active.current;
    if (execution?.provider === provider) {
      active.current = undefined;
      setLatest({ provider, state: { status: "cancelled" } });
      execution.controller.abort();
    }
  }, [provider]);

  const state: KnowledgeRequestState<Result> =
    latest?.provider === provider ? latest.state : { status: "idle" };
  return { state, execute, cancel };
}

export function useKnowledgeSearch(provider: RetrievalProvider) {
  const {
    state,
    execute: search,
    cancel,
  } = useKnowledgeRequest<
    RetrievalProvider,
    RetrievalRequest,
    Awaited<ReturnType<typeof searchKnowledge>>
  >(provider, searchKnowledge);
  return {
    state,
    search,
    cancel,
    passages: state.status === "completed" ? state.result : empty,
  };
}

export function useKnowledgeAnswer(provider: KnowledgeAnswerProvider) {
  const {
    state,
    execute: ask,
    cancel,
  } = useKnowledgeRequest(provider, askKnowledge);
  return {
    state,
    ask,
    cancel,
    citations: state.status === "completed" ? state.result.citations : empty,
  };
}
