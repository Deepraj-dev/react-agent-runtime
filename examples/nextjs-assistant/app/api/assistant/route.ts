import { createOpenAI } from "@ai-sdk/openai";
import { createAiSdkProvider } from "@react-agent-runtime/ai-sdk";
import { createAgentRuntime } from "@react-agent-runtime/core";
import { createModelRegistry } from "@react-agent-runtime/providers";
import { z } from "zod";

export const runtime = "nodejs";

const inputSchema = z.strictObject({
  prompt: z.string().trim().min(1).max(2_000),
});

export async function POST(request: Request) {
  const input = inputSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) {
    return Response.json(
      { error: "Enter a prompt between 1 and 2,000 characters." },
      { status: 400 },
    );
  }

  const { OPENAI_API_KEY, OPENAI_TEXT_MODEL } = process.env;
  if (!OPENAI_API_KEY || !OPENAI_TEXT_MODEL) {
    return Response.json(
      { error: "Configure the OpenAI key and model on the server." },
      { status: 503 },
    );
  }

  const openai = createOpenAI({ apiKey: OPENAI_API_KEY });
  const models = createModelRegistry({
    openai: createAiSdkProvider({
      models: { assistant: { language: openai.chat(OPENAI_TEXT_MODEL) } },
    }),
  });
  const cancellation = new AbortController();
  const encoder = new TextEncoder();

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const assistant = createAgentRuntime<"assistant", string, void>({
        agents: {
          assistant: {
            async run({ input: prompt, signal }) {
              const chunks = models.streamText(
                { primary: { providerId: "openai", modelId: "assistant" } },
                { prompt, signal, maxOutputTokens: 512 },
              );
              for await (const event of chunks) {
                signal.throwIfAborted();
                if (event.type === "text-delta") {
                  controller.enqueue(encoder.encode(event.text));
                }
              }
            },
          },
        },
      });
      const run = assistant.run("assistant", input.data.prompt, {
        signal: AbortSignal.any([request.signal, cancellation.signal]),
        timeoutMs: 45_000,
      });
      void run.result.then((outcome) => {
        if (cancellation.signal.aborted) return;
        if (outcome.status === "completed") controller.close();
        else
          controller.error(new Error("The response ended before completion."));
      });
    },
    cancel() {
      cancellation.abort();
    },
  });

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
