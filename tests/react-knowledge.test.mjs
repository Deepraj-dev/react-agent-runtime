// @vitest-environment jsdom
import {
  useKnowledgeAnswer,
  useKnowledgeSearch,
} from "@react-agent-runtime/react";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const source = {
  path: "guide.md",
  headingPath: ["Retry"],
  startLine: 1,
  endLine: 3,
};
const passage = { id: "one", text: "Retry twice.", score: 0.9, source };

describe("knowledge hooks", () => {
  it("shows current search results while ignoring an older pending response", async () => {
    let finishFirst;
    const first = new Promise((resolve) => {
      finishFirst = resolve;
    });
    const retrieve = vi.fn(({ query }) =>
      query === "first" ? first : [passage],
    );
    const provider = { retrieve };
    const stable = renderHook(() => useKnowledgeSearch(provider));
    let old;
    try {
      await act(async () => {
        old = stable.result.current
          .search({ query: "first" })
          .catch((error) => error);
        await Promise.resolve();
        await stable.result.current.search({ query: "second" });
        finishFirst([]);
        expect((await old).name).toBe("AbortError");
      });
      expect(stable.result.current.state.status).toBe("completed");
      expect(stable.result.current.passages).toEqual([passage]);
      expect(retrieve.mock.calls[0][0].signal.aborted).toBe(true);
    } finally {
      stable.unmount();
    }
  });

  it("keeps a replacement search loading if an abort listener starts it during cancellation", async () => {
    let finish;
    let startReplacement;
    let replacement;
    const provider = {
      retrieve: ({ query, signal }) => {
        if (query === "first") {
          signal.addEventListener(
            "abort",
            () => {
              replacement = startReplacement();
            },
            { once: true },
          );
          return new Promise(() => {});
        }
        return new Promise((resolve) => {
          finish = resolve;
        });
      },
    };
    const hook = renderHook(() => useKnowledgeSearch(provider));
    let first;
    try {
      await act(async () => {
        startReplacement = () =>
          hook.result.current.search({ query: "replacement" });
        first = hook.result.current
          .search({ query: "first" })
          .catch((error) => error);
        await Promise.resolve();
      });

      await act(async () => {
        hook.result.current.cancel();
        expect((await first).name).toBe("AbortError");
      });
      expect(hook.result.current.state.status).toBe("loading");

      await act(async () => {
        finish([passage]);
        await replacement;
      });
      expect(hook.result.current.passages).toEqual([passage]);
    } finally {
      await act(async () => {
        finish?.([]);
        await replacement;
      });
      hook.unmount();
    }
  });

  it("cancels a search on unmount", async () => {
    const provider = { retrieve: vi.fn(() => new Promise(() => {})) };
    const hook = renderHook(() => useKnowledgeSearch(provider));
    let pending;
    await act(async () => {
      pending = hook.result.current
        .search({ query: "first" })
        .catch((error) => error);
      await Promise.resolve();
    });
    hook.unmount();

    expect((await pending).name).toBe("AbortError");
    expect(provider.retrieve.mock.calls[0][0].signal.aborted).toBe(true);
  });

  it("returns to idle when switching back to a provider whose search was aborted", async () => {
    const first = { retrieve: () => new Promise(() => {}) };
    const second = { retrieve: () => [] };
    const hook = renderHook(({ provider }) => useKnowledgeSearch(provider), {
      initialProps: { provider: first },
    });
    let pending;
    await act(async () => {
      pending = hook.result.current
        .search({ query: "retry" })
        .catch((error) => error);
    });
    expect(hook.result.current.state.status).toBe("loading");

    hook.rerender({ provider: second });
    expect((await pending).name).toBe("AbortError");
    hook.rerender({ provider: first });
    expect(hook.result.current.state.status).toBe("idle");
  });

  it("exposes citations returned by an answer provider", async () => {
    const citation = {
      number: 1,
      passageId: "one",
      quote: "Retry twice.",
      source,
    };
    const provider = {
      answer: () => ({
        status: "answered",
        answer: "Retry twice. [1]",
        citations: [citation],
      }),
    };
    const { result } = renderHook(() => useKnowledgeAnswer(provider));
    expect(result.current.citations).toEqual([]);

    await act(async () => {
      await result.current.ask({ query: "How many retries?" });
    });

    expect(result.current.state.status).toBe("completed");
    expect(result.current.citations).toEqual([citation]);
  });
});
