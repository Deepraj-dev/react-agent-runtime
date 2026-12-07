import { normalizeScope } from "@react-agent-runtime/memory";
import { RetrievalError } from "./contracts.js";
import type {
  KnowledgeAnswer,
  KnowledgeAnswerProvider,
  KnowledgeQuestion,
  RetrievalFilter,
  RetrievalProvider,
  RetrievalRequest,
  RetrievedPassage,
  SourceLocation,
} from "./contracts.js";

function positive(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

function isTextArray(value: unknown): value is readonly string[] {
  return (
    Array.isArray(value) &&
    Array.from(value).every((item) => typeof item === "string")
  );
}

function location(source: SourceLocation): SourceLocation {
  if (
    typeof source?.path !== "string" ||
    !source.path.trim() ||
    !isTextArray(source.headingPath) ||
    !positive(source.startLine) ||
    !positive(source.endLine) ||
    source.endLine < source.startLine
  ) {
    throw new RetrievalError(
      "invalid-result",
      "The provider returned an invalid source location.",
    );
  }
  return Object.freeze({
    path: source.path,
    headingPath: Object.freeze([...source.headingPath]),
    startLine: source.startLine,
    endLine: source.endLine,
  });
}

function normalizeQuestion({
  query,
  scope,
  signal,
}: KnowledgeQuestion): KnowledgeQuestion {
  signal?.throwIfAborted();
  if (typeof query !== "string" || !query.trim())
    throw new TypeError("A knowledge query must contain text.");
  return {
    query: query.trim(),
    ...(scope === undefined ? {} : { scope: normalizeScope(scope) }),
    ...(signal === undefined ? {} : { signal }),
  };
}

function normalizeFilter(
  filter?: RetrievalFilter,
): RetrievalFilter | undefined {
  if (filter === undefined) return undefined;
  const { pathPrefix, headingPrefix, minScore } = filter;
  if (
    (pathPrefix !== undefined &&
      (typeof pathPrefix !== "string" || !pathPrefix.trim())) ||
    (headingPrefix !== undefined && !isTextArray(headingPrefix)) ||
    (minScore !== undefined && !Number.isFinite(minScore))
  )
    throw new TypeError("Invalid retrieval filter.");

  return Object.freeze({
    ...(pathPrefix === undefined
      ? {}
      : { pathPrefix: pathPrefix.replace(/\/+$/, "") || "/" }),
    ...(headingPrefix === undefined
      ? {}
      : { headingPrefix: Object.freeze([...headingPrefix]) }),
    ...(minScore === undefined ? {} : { minScore }),
  });
}

function matches(passage: RetrievedPassage, filter: RetrievalFilter): boolean {
  const { pathPrefix, headingPrefix, minScore } = filter;
  return (
    (pathPrefix === undefined ||
      passage.source.path === pathPrefix ||
      passage.source.path.startsWith(
        pathPrefix === "/" ? "/" : `${pathPrefix}/`,
      )) &&
    (headingPrefix === undefined ||
      headingPrefix.every(
        (heading, index) => passage.source.headingPath[index] === heading,
      )) &&
    (minScore === undefined || passage.score >= minScore)
  );
}

async function waitForProvider<Value>(
  signal: AbortSignal | undefined,
  operation: () => Value | PromiseLike<Value>,
): Promise<Value> {
  if (!signal) return operation();

  signal.throwIfAborted();
  let onAbort = () => {};
  const cancelled = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
  });

  try {
    return await Promise.race([
      cancelled,
      Promise.resolve().then(() => {
        signal.throwIfAborted();
        return operation();
      }),
    ]);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

export async function searchKnowledge(
  provider: RetrievalProvider,
  request: RetrievalRequest,
): Promise<readonly RetrievedPassage[]> {
  const question = normalizeQuestion(request);
  const { limit = 5 } = request;
  if (!positive(limit))
    throw new RangeError("Retrieval limit must be a positive safe integer.");
  const filter = normalizeFilter(request.filter);
  const candidates = await waitForProvider(question.signal, () =>
    provider.retrieve({ ...question, limit, ...(filter && { filter }) }),
  );
  question.signal?.throwIfAborted();
  if (!Array.isArray(candidates))
    throw new RetrievalError(
      "invalid-result",
      "The provider did not return passages.",
    );

  const seen = new Set<string>();
  const passages: RetrievedPassage[] = [];
  for (const candidate of candidates) {
    if (
      typeof candidate?.id !== "string" ||
      !candidate.id.trim() ||
      typeof candidate.text !== "string" ||
      !Number.isFinite(candidate.score)
    ) {
      throw new RetrievalError(
        "invalid-result",
        "The provider returned an invalid passage.",
      );
    }
    const passage = Object.freeze({
      id: candidate.id,
      text: candidate.text,
      score: candidate.score,
      source: location(candidate.source),
    });

    if (seen.has(passage.id) || (filter && !matches(passage, filter))) continue;
    passages.push(passage);
    seen.add(passage.id);
    if (passages.length === limit) break;
  }

  return Object.freeze(passages);
}

export async function askKnowledge(
  provider: KnowledgeAnswerProvider,
  request: KnowledgeQuestion,
): Promise<KnowledgeAnswer> {
  const question = normalizeQuestion(request);
  const result = await waitForProvider(question.signal, () =>
    provider.answer(question),
  );
  question.signal?.throwIfAborted();
  if (
    (result?.status !== "answered" &&
      result?.status !== "insufficient_evidence") ||
    typeof result.answer !== "string" ||
    !Array.isArray(result.citations) ||
    (result.status === "answered"
      ? result.citations.length === 0
      : result.citations.length !== 0)
  ) {
    throw new RetrievalError(
      "invalid-result",
      "The provider returned an invalid knowledge answer.",
    );
  }

  const seen = new Set<number>();
  const citations = Array.from(result.citations, (citation) => {
    if (
      !positive(citation?.number) ||
      seen.has(citation.number) ||
      typeof citation.passageId !== "string" ||
      !citation.passageId.trim() ||
      typeof citation.quote !== "string" ||
      !citation.quote.trim()
    ) {
      throw new RetrievalError(
        "invalid-result",
        "The provider returned an invalid citation.",
      );
    }
    seen.add(citation.number);
    return Object.freeze({
      number: citation.number,
      passageId: citation.passageId,
      quote: citation.quote,
      source: location(citation.source),
    });
  });

  return Object.freeze({
    status: result.status,
    answer: result.answer,
    citations: Object.freeze(citations),
  });
}
