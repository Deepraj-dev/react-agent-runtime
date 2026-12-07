import type { MemoryScope } from "@react-agent-runtime/memory";

type Awaitable<T> = T | PromiseLike<T>;

export interface SourceLocation {
  readonly path: string;
  readonly headingPath: readonly string[];
  readonly startLine: number;
  readonly endLine: number;
}

export interface RetrievedPassage {
  readonly id: string;
  readonly text: string;
  readonly score: number;
  readonly source: SourceLocation;
}

export interface RetrievalFilter {
  readonly pathPrefix?: string;
  readonly headingPrefix?: readonly string[];
  readonly minScore?: number;
}

export interface KnowledgeQuestion {
  readonly query: string;
  readonly scope?: MemoryScope;
  readonly signal?: AbortSignal;
}

export interface RetrievalRequest extends KnowledgeQuestion {
  readonly limit?: number;
  readonly filter?: RetrievalFilter;
}

export interface RetrievalProvider {
  retrieve(request: RetrievalRequest): Awaitable<readonly RetrievedPassage[]>;
}

export interface KnowledgeCitation {
  readonly number: number;
  readonly passageId: string;
  readonly quote: string;
  readonly source: SourceLocation;
}

export interface KnowledgeAnswer {
  readonly status: "answered" | "insufficient_evidence";
  readonly answer: string;
  readonly citations: readonly KnowledgeCitation[];
}

export interface KnowledgeAnswerProvider {
  answer(request: KnowledgeQuestion): Awaitable<KnowledgeAnswer>;
}

export class RetrievalError extends Error {
  override readonly name = "RetrievalError";

  constructor(
    readonly code:
      "invalid-result" | "unsupported-capability" | "unsupported-answer",
    message: string,
  ) {
    super(message);
  }
}
