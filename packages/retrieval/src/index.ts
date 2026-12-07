export { RetrievalError } from "./contracts.js";
export type {
  KnowledgeAnswer,
  KnowledgeAnswerProvider,
  KnowledgeCitation,
  KnowledgeQuestion,
  RetrievalFilter,
  RetrievalProvider,
  RetrievalRequest,
  RetrievedPassage,
  SourceLocation,
} from "./contracts.js";
export { prepareKnowledgePrompt } from "./prompt.js";
export type { KnowledgePrompt } from "./prompt.js";
export { askKnowledge, searchKnowledge } from "./retrieve.js";
