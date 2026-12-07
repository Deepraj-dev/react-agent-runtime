import { z } from "zod";
import { ToolError } from "./contracts.js";
import type { ToolContext, ToolEffect } from "./contracts.js";

export const implementation = Symbol("tool definition");

export type ToolInputSchema = ReturnType<z.ZodType["toJSONSchema"]>;

export interface ToolDescriptor {
  readonly name: string;
  readonly description: string;
  readonly effect: ToolEffect;
  readonly requiresApproval: boolean;
  readonly inputSchema: ToolInputSchema;
}

export interface Tool<Input, Output> {
  readonly [implementation]: {
    readonly metadata: Omit<ToolDescriptor, "name">;
    readonly timeoutMs: number | undefined;
    readonly maxRetries: number;
    readonly parseInput: (value: unknown) => Promise<unknown>;
    readonly execute: (input: unknown, context: ToolContext) => unknown;
    readonly validateOutput: (value: unknown) => Promise<Output>;
    readonly inputType?: Input;
  };
}

export interface ToolDefinition<
  Input extends z.ZodType,
  Output extends z.ZodType,
> {
  readonly description: string;
  readonly input: Input;
  readonly output: Output;
  readonly effect?: ToolEffect;
  readonly requiresApproval?: boolean;
  readonly timeoutMs?: number;
  readonly maxRetries?: number;
  readonly execute: (
    input: z.output<Input>,
    context: ToolContext,
  ) => z.input<Output> | PromiseLike<z.input<Output>>;
}

export function defineTool<Input extends z.ZodType, Output extends z.ZodType>(
  definition: ToolDefinition<Input, Output>,
): Tool<z.input<Input>, z.output<Output>> {
  const {
    input,
    output,
    description,
    effect = "read-only",
    timeoutMs,
    maxRetries = 0,
  } = definition;
  if (!["read-only", "state-changing", "destructive"].includes(effect)) {
    throw new TypeError("Invalid tool effect.");
  }
  if (
    timeoutMs !== undefined &&
    (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647)
  ) {
    throw new RangeError("timeoutMs must be an integer from 1 to 2147483647.");
  }
  if (
    !Number.isSafeInteger(maxRetries) ||
    maxRetries < 0 ||
    (effect !== "read-only" && maxRetries !== 0)
  ) {
    throw new RangeError(
      "Only read-only tools can configure a nonnegative retry count.",
    );
  }

  const inputSchema = z.toJSONSchema(input, { io: "input", target: "draft-7" });

  return {
    [implementation]: {
      metadata: {
        description,
        effect,
        requiresApproval:
          effect === "destructive" || definition.requiresApproval === true,
        inputSchema,
      },
      timeoutMs,
      maxRetries,
      async parseInput(value) {
        // Detach model-supplied objects before async authorization and handler execution.
        let parsed;
        try {
          parsed = await input.safeParseAsync(structuredClone(value));
        } catch {
          throw new ToolError(
            "invalid-input",
            "Tool input could not be validated.",
          );
        }
        if (!parsed.success)
          throw new ToolError(
            "invalid-input",
            "Tool input did not match its schema.",
          );
        return parsed.data;
      },
      execute(value, context) {
        // The registry invokes this only after parseInput successfully validates the value.
        return definition.execute(value as z.output<Input>, context);
      },
      async validateOutput(value) {
        let parsed;
        try {
          parsed = await output.safeParseAsync(value);
        } catch {
          throw new ToolError(
            "invalid-output",
            "Tool output could not be validated.",
          );
        }
        if (!parsed.success)
          throw new ToolError(
            "invalid-output",
            "Tool output did not match its schema.",
          );
        return parsed.data;
      },
    },
  };
}
