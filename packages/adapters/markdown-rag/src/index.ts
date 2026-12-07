import { RetrievalError } from "@react-agent-runtime/retrieval";
import type {
  KnowledgeAnswer,
  KnowledgeAnswerProvider,
  KnowledgeCitation,
  KnowledgeQuestion,
  RetrievalProvider,
  RetrievalRequest,
  SourceLocation,
} from "@react-agent-runtime/retrieval";

export interface MarkdownPassage extends SourceLocation {
  readonly id: string;
  readonly text: string;
  readonly score: number;
}

interface MarkdownCapabilityError {
  readonly code: "UNSUPPORTED_MODEL_CAPABILITY";
}

export type MarkdownSearch = (
  query: string,
  options: {
    readonly topK: number;
    readonly abortSignal?: AbortSignal;
    readonly scope?: RetrievalRequest["scope"];
  },
) => PromiseLike<readonly MarkdownPassage[] | MarkdownCapabilityError>;

type MarkdownCitation = SourceLocation & Omit<KnowledgeCitation, "source">;
export type MarkdownAsk = (
  query: string,
  options: {
    readonly abortSignal?: AbortSignal;
    readonly scope?: KnowledgeQuestion["scope"];
  },
) => PromiseLike<
  | MarkdownCapabilityError
  | {
      readonly status: KnowledgeAnswer["status"] | "tool_results";
      readonly answer: string;
      readonly citations: readonly MarkdownCitation[];
    }
>;

function source({
  path,
  headingPath,
  startLine,
  endLine,
}: SourceLocation): SourceLocation {
  return { path, headingPath, startLine, endLine };
}

export function createMarkdownRagProvider(
  search: MarkdownSearch,
  { candidateLimit = 25 } = {},
): RetrievalProvider {
  if (!Number.isSafeInteger(candidateLimit) || candidateLimit < 1)
    throw new RangeError("candidateLimit must be a positive safe integer.");

  return {
    async retrieve({ query, limit = 5, filter, scope, signal }) {
      signal?.throwIfAborted();
      const result = await search(query, {
        topK: filter ? Math.max(limit, candidateLimit) : limit,
        ...(scope && { scope }),
        ...(signal && { abortSignal: signal }),
      });
      signal?.throwIfAborted();

      if ("code" in result) {
        throw new RetrievalError(
          "unsupported-capability",
          "The Markdown RAG embedding model does not support this search.",
        );
      }

      return result.map((passage) => ({
        id: passage.id,
        text: passage.text,
        score: passage.score,
        source: source(passage),
      }));
    },
  };
}

export function createMarkdownRagAnswerProvider(
  ask: MarkdownAsk,
): KnowledgeAnswerProvider {
  return {
    async answer({ query, scope, signal }) {
      signal?.throwIfAborted();
      const result = await ask(query, {
        ...(scope && { scope }),
        ...(signal && { abortSignal: signal }),
      });
      signal?.throwIfAborted();

      if ("code" in result) {
        throw new RetrievalError(
          "unsupported-capability",
          "The Markdown RAG model does not support this answer request.",
        );
      }
      if (result.status === "tool_results") {
        throw new RetrievalError(
          "unsupported-answer",
          "The Markdown RAG adapter expects a cited answer or an evidence abstention.",
        );
      }

      return {
        status: result.status,
        answer: result.answer,
        citations: result.citations.map((citation) => ({
          number: citation.number,
          passageId: citation.passageId,
          quote: citation.quote,
          source: source(citation),
        })),
      };
    },
  };
}
