import { jsonSchema, tool } from "ai";
import type { ToolSet } from "ai";
import { ToolError } from "@react-agent-runtime/tools";
import type { ToolExecutor, ToolInvocation } from "@react-agent-runtime/tools";

export interface AiSdkToolOptions extends ToolInvocation {
  readonly allow: readonly string[];
}

export function createAiSdkTools(
  registry: ToolExecutor,
  options: AiSdkToolOptions,
): ToolSet {
  const { allow, signal, ...invocation } = options;
  const available = new Map(
    registry.listTools().map((descriptor) => [descriptor.name, descriptor]),
  );

  return Object.fromEntries(
    [...new Set(allow)].map((name) => {
      const descriptor = available.get(name);
      if (!descriptor)
        throw new ToolError(
          "unknown-tool",
          "Cannot expose an unregistered tool.",
        );

      return [
        name,
        tool({
          description: descriptor.description,
          // Zod emits Draft 7 here, but its declaration also covers older drafts.
          inputSchema: jsonSchema(
            descriptor.inputSchema as Parameters<typeof jsonSchema>[0],
          ),
          execute(input, { abortSignal }) {
            const executionSignal =
              signal && abortSignal
                ? AbortSignal.any([signal, abortSignal])
                : (signal ?? abortSignal);
            return registry.executeUnknown(name, input, {
              ...invocation,
              ...(executionSignal === undefined
                ? {}
                : { signal: executionSignal }),
            });
          },
        }),
      ];
    }),
  );
}
