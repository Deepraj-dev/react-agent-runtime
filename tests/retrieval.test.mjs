/* global AbortController */
import {
  createMarkdownRagAnswerProvider,
  createMarkdownRagProvider,
} from "@react-agent-runtime/markdown-rag";
import {
  askKnowledge,
  prepareKnowledgePrompt,
  searchKnowledge,
} from "@react-agent-runtime/retrieval";
import { describe, expect, it, vi } from "vitest";

const source = {
  path: "guides/retries.md",
  headingPath: ["API", "Retries"],
  startLine: 3,
  endLine: 6,
};
const query = { query: "  How do retries work?  " };
const passage = (id, extra = {}) => ({
  id,
  text: "Retry twice.",
  score: 0.9,
  source,
  ...extra,
});

describe("provider-neutral retrieval", () => {
  it("normalizes a scoped query and applies metadata filters before deduplication and limits", async () => {
    const scope = { ownerId: "owner", agentId: "support", sessionId: "one" };
    const filter = {
      pathPrefix: "guides/",
      headingPrefix: ["API"],
      minScore: 0.5,
    };
    const retrieve = vi.fn(() => [
      passage("duplicated", {
        source: { ...source, path: "guides-example/retries.md" },
      }),
      passage("low", { score: 0.2 }),
      passage("duplicated"),
      passage("duplicated", { text: "duplicate" }),
      passage("next"),
      passage("extra"),
    ]);

    const results = await searchKnowledge(
      { retrieve },
      { ...query, scope, filter, limit: 2 },
    );
    expect(results.map(({ id }) => id)).toEqual(["duplicated", "next"]);
    expect(retrieve).toHaveBeenCalledExactlyOnceWith({
      query: "How do retries work?",
      scope,
      filter: { ...filter, pathPrefix: "guides" },
      limit: 2,
    });
    expect(Object.isFrozen(results[0].source.headingPath)).toBe(true);
  });

  it("cancels a pending search even if the provider is slow to stop", async () => {
    const controller = new AbortController();
    const retrieve = vi.fn(() => new Promise(() => {}));
    const result = searchKnowledge(
      { retrieve },
      { ...query, signal: controller.signal },
    );
    await Promise.resolve();
    controller.abort("stop");

    await expect(result).rejects.toBe("stop");
    expect(retrieve.mock.calls[0][0].signal).toBe(controller.signal);
  });

  it("rejects malformed locations and duplicate citation markers", async () => {
    await expect(
      searchKnowledge(
        {
          retrieve: () => [
            passage("bad", { source: { ...source, endLine: 1 } }),
          ],
        },
        query,
      ),
    ).rejects.toMatchObject({ code: "invalid-result" });

    const citation = {
      number: 1,
      passageId: "first",
      quote: "Retry twice.",
      source,
    };
    await expect(
      askKnowledge(
        {
          answer: () => ({
            status: "answered",
            answer: "Retry twice. [1]",
            citations: [citation, citation],
          }),
        },
        query,
      ),
    ).rejects.toMatchObject({ code: "invalid-result" });
  });

  it("rejects sparse heading and citation arrays from in-process providers", async () => {
    const sparse = Array(1);
    await expect(
      searchKnowledge(
        {
          retrieve: () => [
            passage("bad", { source: { ...source, headingPath: sparse } }),
          ],
        },
        query,
      ),
    ).rejects.toMatchObject({ code: "invalid-result" });

    await expect(
      askKnowledge(
        {
          answer: () => ({
            status: "answered",
            answer: "Retry twice. [1]",
            citations: sparse,
          }),
        },
        query,
      ),
    ).rejects.toMatchObject({ code: "invalid-result" });
  });

  it("includes only passages admitted by the prompt budget", async () => {
    const first = passage("first");
    const second = passage("second", { text: "large".repeat(300) });
    const options = {
      template: {
        id: "support",
        version: 1,
        instructions: "Answer from the supplied evidence.",
      },
      budget: { maxTokens: 500 },
    };

    const result = await prepareKnowledgePrompt(
      { retrieve: () => [first, second] },
      query,
      options,
    );

    expect(result.includedContextIds).toEqual(["first"]);
    expect(result.passages).toEqual([first]);
    expect(JSON.parse(result.prompt).request).toBe("How do retries work?");
    expect(JSON.parse(JSON.parse(result.prompt).context[0].content)).toEqual({
      source,
      text: first.text,
    });
  });
  it("keeps the prompt query aligned with an in-flight retrieval", async () => {
    const request = { query: "Original question" };
    const provider = {
      async retrieve({ query }) {
        expect(query).toBe("Original question");
        request.query = "Later question";
        return [passage("first")];
      },
    };

    const result = await prepareKnowledgePrompt(provider, request, {
      template: {
        id: "support",
        version: 1,
        instructions: "Answer from the provided evidence.",
      },
      budget: { maxTokens: 1000 },
    });

    expect(JSON.parse(result.prompt).request).toBe("Original question");
  });
});

describe("Markdown RAG Toolkit adapters", () => {
  it("overfetches filtered candidates and preserves source paths, headings and inclusive lines", async () => {
    const search = vi.fn(async () => [
      { id: "one", ...source, text: "Retry twice.", score: 0.8 },
      {
        id: "two",
        ...source,
        path: "internal/private.md",
        text: "Omit.",
        score: 0.7,
      },
    ]);
    const controller = new AbortController();
    const filters = { pathPrefix: "guides" };
    const provider = createMarkdownRagProvider(search, { candidateLimit: 12 });

    await expect(
      searchKnowledge(provider, {
        ...query,
        filter: filters,
        limit: 1,
        signal: controller.signal,
      }),
    ).resolves.toEqual([passage("one", { score: 0.8 })]);
    expect(search).toHaveBeenCalledExactlyOnceWith("How do retries work?", {
      topK: 12,
      abortSignal: controller.signal,
    });
  });

  it("carries verified citations and insufficient-evidence answers through the answer adapter", async () => {
    const citation = {
      number: 1,
      passageId: "one",
      quote: "Retry twice.",
      ...source,
    };
    const ask = vi
      .fn()
      .mockResolvedValueOnce({
        status: "answered",
        answer: "Retry twice. [1]",
        citations: [citation],
      })
      .mockResolvedValueOnce({
        status: "insufficient_evidence",
        answer: "No source supports this.",
        citations: [],
      })
      .mockResolvedValueOnce({
        status: "tool_results",
        answer: "tool only",
        citations: [],
      });
    const provider = createMarkdownRagAnswerProvider(ask);

    await expect(askKnowledge(provider, query)).resolves.toEqual({
      status: "answered",
      answer: "Retry twice. [1]",
      citations: [
        { number: 1, passageId: "one", quote: "Retry twice.", source },
      ],
    });
    await expect(askKnowledge(provider, query)).resolves.toMatchObject({
      status: "insufficient_evidence",
      citations: [],
    });
    await expect(askKnowledge(provider, query)).rejects.toMatchObject({
      code: "unsupported-answer",
    });
  });

  it("maps unsupported model capabilities to an application error", async () => {
    const provider = createMarkdownRagProvider(async () => ({
      code: "UNSUPPORTED_MODEL_CAPABILITY",
    }));
    await expect(searchKnowledge(provider, query)).rejects.toMatchObject({
      code: "unsupported-capability",
    });
  });
});
