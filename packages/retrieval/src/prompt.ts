import { composePrompt } from "@react-agent-runtime/context";
import type { ComposedPrompt, PromptInput } from "@react-agent-runtime/context";
import type {
  RetrievalProvider,
  RetrievalRequest,
  RetrievedPassage,
} from "./contracts.js";
import { searchKnowledge } from "./retrieve.js";

export interface KnowledgePrompt extends ComposedPrompt {
  readonly passages: readonly RetrievedPassage[];
}

export async function prepareKnowledgePrompt(
  provider: RetrievalProvider,
  request: RetrievalRequest,
  options: Omit<PromptInput, "request" | "context">,
): Promise<KnowledgePrompt> {
  const question = { ...request };
  const retrieved = await searchKnowledge(provider, question);
  question.signal?.throwIfAborted();

  const composed = composePrompt({
    ...options,
    request: question.query.trim(),
    context: retrieved.map(({ id, source, text }, index) => ({
      id,
      content: JSON.stringify({ source, text }),
      priority: retrieved.length - index,
    })),
  });

  const included = new Set(composed.includedContextIds);
  return {
    ...composed,
    passages: Object.freeze(retrieved.filter(({ id }) => included.has(id))),
  };
}
