export const providerExample = `import { createOpenAI } from "@ai-sdk/openai";
import { createAiSdkProvider } from "@react-agent-runtime/ai-sdk";
import { createAgentRuntime } from "@react-agent-runtime/core";
import { createModelRegistry } from "@react-agent-runtime/providers";

const { OPENAI_API_KEY, OPENAI_TEXT_MODEL } = process.env;
if (!OPENAI_API_KEY || !OPENAI_TEXT_MODEL) {
  throw new Error("Set your OpenAI API key and text model on the server.");
}

const openai = createOpenAI({ apiKey: OPENAI_API_KEY });
const models = createModelRegistry({
  openai: createAiSdkProvider({
    models: { assistant: { language: openai.chat(OPENAI_TEXT_MODEL) } },
  }),
});
const route = { primary: { providerId: "openai", modelId: "assistant" } };

const runtime = createAgentRuntime({
  agents: {
    assistant: {
      async run({ input, signal }: { input: string; signal: AbortSignal }) {
        const stream = models.streamText(route, { prompt: input, signal });
        for await (const event of stream) {
          if (event.type === "text-delta") process.stdout.write(event.text);
        }
      },
    },
  },
});

const { result } = runtime.run("assistant", "Explain workflow checkpoints.");
const outcome = await result;
if (outcome.status !== "completed") {
  throw new Error("Agent run " + outcome.status);
}`;

export const retrievalExample = `import { search } from "markdown-rag-toolkit";
import { createMarkdownRagProvider } from "@react-agent-runtime/markdown-rag";
import { searchKnowledge } from "@react-agent-runtime/retrieval";

// Build the Markdown index before serving queries.
const provider = createMarkdownRagProvider((query, { topK }) =>
  search(query, { indexPath: ".mdrag/index.json", topK }),
);

const passages = await searchKnowledge(provider, {
  query: "How do workflow retries work?",
  limit: 3,
});

// Pass the retrieved evidence to your model and display the source links.
console.log(passages);`;

export const approvalExample = `import { createToolGuardrails } from "@react-agent-runtime/guardrails";
import { createToolRegistry, defineTool } from "@react-agent-runtime/tools";
import { z } from "zod";

const drafts = new Map<string, string>();
const guardrails = createToolGuardrails({
  authorize: ({ actorId }) => actorId === "editor",
  requiresApproval: ({ effect }) => effect === "state-changing",
  canReview: (reviewerId) => reviewerId === "supervisor",
});

const tools = createToolRegistry(
  {
    saveDraft: defineTool({
      description: "Save a ticket draft.",
      effect: "state-changing",
      input: z.object({ ticketId: z.string(), draft: z.string() }),
      output: z.string(),
      execute: ({ ticketId, draft }) => {
        drafts.set(ticketId, draft);
        return ticketId;
      },
    }),
  },
  guardrails.registryOptions,
);

// Derive actorId from the authenticated server session.
export function submitDraft(actorId: string, ticketId: string, draft: string) {
  return tools.execute("saveDraft", { ticketId, draft }, { actorId });
}

// Call this from a separate request using the authenticated reviewer ID.
export function approveDraft(reviewerId: string, approvalId: string) {
  return guardrails.decide(reviewerId, approvalId, "approved");
}`;

export const uiExample = `import {
  createUiRegistry,
  defineUiComponent,
  parseUiDocument,
} from "@react-agent-runtime/generative-ui";
import { UiRenderer } from "@react-agent-runtime/generative-ui/react";
import { z } from "zod";

const registry = createUiRegistry({
  summary: defineUiComponent({
    description: "A preview of the request before submission.",
    props: z.strictObject({ text: z.string().max(200) }),
    component: ({ text }) => <p>{text}</p>,
  }),
});

export function RequestPreview({ modelOutput }: { modelOutput: unknown }) {
  const ui = parseUiDocument(modelOutput, registry, {
    allowedComponents: ["summary"],
  });
  return <UiRenderer document={ui} />;
}`;
