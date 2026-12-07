export interface ModelRef {
  readonly providerId: string;
  readonly modelId: string;
}

export interface ModelRoute {
  readonly primary: ModelRef;
  readonly fallback?: readonly ModelRef[];
}

export interface ModelCapabilities {
  readonly text?: boolean;
  readonly streaming?: boolean;
  readonly embeddings?: boolean;
}

export interface TextRequest {
  readonly prompt: string;
  readonly system?: string;
  readonly maxOutputTokens?: number;
  readonly signal?: AbortSignal;
}

export interface EmbeddingRequest {
  readonly values: readonly string[];
  readonly signal?: AbortSignal;
}

export interface TextUsage {
  readonly inputTokens: number | undefined;
  readonly outputTokens: number | undefined;
  readonly totalTokens: number | undefined;
}

export interface TextResult {
  readonly text: string;
  readonly usage: TextUsage;
}

export type TextEvent =
  | { readonly type: "text-delta"; readonly text: string }
  | { readonly type: "finish"; readonly usage: TextUsage };

export interface EmbeddingResult {
  readonly embeddings: readonly (readonly number[])[];
  readonly tokens: number | undefined;
}

export interface ModelProvider {
  describeModel(modelId: string): ModelCapabilities | undefined;
  generateText?(modelId: string, request: TextRequest): Promise<TextResult>;
  streamText?(modelId: string, request: TextRequest): AsyncIterable<TextEvent>;
  embed?(modelId: string, request: EmbeddingRequest): Promise<EmbeddingResult>;
}

export type ProviderErrorCode =
  "configuration" | "request" | "rate-limit" | "unavailable";

export class ProviderError extends Error {
  override readonly name = "ProviderError";

  constructor(
    readonly code: ProviderErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export type ModelResult<Result> = Result & { readonly model: ModelRef };

export interface ModelRegistry {
  describeModel(model: ModelRef): ModelCapabilities | undefined;
  generateText(
    route: ModelRoute,
    request: TextRequest,
  ): Promise<ModelResult<TextResult>>;
  streamText(
    route: ModelRoute,
    request: TextRequest,
  ): AsyncIterable<ModelResult<TextEvent>>;
  embed(
    route: ModelRoute,
    request: EmbeddingRequest,
  ): Promise<ModelResult<EmbeddingResult>>;
}
