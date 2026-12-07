import { RetryableToolError, ToolError } from "./contracts.js";
import type {
  ToolAuthorization,
  ToolContext,
  ToolInvocation,
  ToolPolicy,
  ToolRegistryOptions,
  ToolTraceEvent,
} from "./contracts.js";
import { implementation } from "./definition.js";
import type { Tool, ToolDescriptor } from "./definition.js";

type AnyTool = Tool<unknown, unknown>;
type ToolInput<T> = T extends Tool<infer Input, unknown> ? Input : never;
type ToolOutput<T> = T extends Tool<unknown, infer Output> ? Output : never;
type ToolName<T> = Extract<keyof T, string>;

export interface ToolExecutor {
  listTools(): readonly ToolDescriptor[];
  executeUnknown(
    name: string,
    input: unknown,
    invocation?: ToolInvocation,
  ): Promise<unknown>;
}

export interface ToolRegistry<Tools> extends ToolExecutor {
  execute<Name extends ToolName<Tools>>(
    name: Name,
    input: ToolInput<Tools[Name]>,
    invocation?: ToolInvocation,
  ): Promise<ToolOutput<Tools[Name]>>;
}

async function allowed(
  policy: ToolPolicy,
  authorization: ToolAuthorization,
  fallback: ToolError,
): Promise<void> {
  try {
    if ((await policy(authorization)) === true) return;
  } catch {
    // Policy exceptions deny the request without exposing application error details.
  }
  throw fallback;
}

async function abortable<Value>(
  signal: AbortSignal,
  action: () => Promise<Value>,
): Promise<Value> {
  signal.throwIfAborted();
  let onAbort: () => void = () => {};
  const aborted = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    return await Promise.race([aborted, action()]);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

export function createToolRegistry<
  Tools extends Readonly<Record<string, AnyTool>>,
>(tools: Tools, options: ToolRegistryOptions = {}): ToolRegistry<Tools> {
  const registered = new Map(
    Object.entries(tools).map(([name, tool]) => {
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(name))
        throw new TypeError("Invalid tool name.");
      return [name, tool[implementation]];
    }),
  );
  let nextExecutionId = 0;

  function trace(event: ToolTraceEvent): void {
    try {
      const pending = options.onTrace?.(Object.freeze(event));
      if (pending) void Promise.resolve(pending).catch(() => {});
    } catch {
      // Observers cannot change the result of an execution.
    }
  }

  async function executeUnknown(
    name: string,
    rawInput: unknown,
    invocation: ToolInvocation = {},
  ): Promise<unknown> {
    const tool = registered.get(name);
    if (!tool) throw new ToolError("unknown-tool", "Tool is not registered.");

    const controller = new AbortController();
    const signal = invocation.signal
      ? AbortSignal.any([invocation.signal, controller.signal])
      : controller.signal;
    const identity = {
      executionId: `tool-${++nextExecutionId}`,
      tool: name,
      effect: tool.metadata.effect,
      ...(invocation.runId === undefined ? {} : { runId: invocation.runId }),
    };
    const context: ToolContext = Object.freeze({
      ...identity,
      signal,
      ...(invocation.actorId === undefined
        ? {}
        : { actorId: invocation.actorId }),
    });

    const startedAt = Date.now();
    const duration = () => Math.max(0, Date.now() - startedAt);
    const timedOut = new ToolError("timeout", "Tool execution timed out.");
    const timeout =
      tool.timeoutMs === undefined
        ? undefined
        : setTimeout(() => controller.abort(timedOut), tool.timeoutMs);
    trace({ ...identity, type: "tool.started" });

    try {
      const result = await abortable(signal, async () => {
        const input = await tool.parseInput(rawInput);
        signal.throwIfAborted();
        const authorization = Object.freeze({ ...context, input });
        const denied = new ToolError(
          "permission-denied",
          "Tool execution was not authorized.",
        );
        if (options.authorize)
          await allowed(options.authorize, authorization, denied);
        else if (context.effect !== "read-only") throw denied;

        signal.throwIfAborted();
        let requiresApproval = tool.metadata.requiresApproval;
        if (!requiresApproval && options.requiresApproval) {
          try {
            requiresApproval = await options.requiresApproval(authorization);
            if (typeof requiresApproval !== "boolean") throw denied;
          } catch {
            throw denied;
          }
        }
        signal.throwIfAborted();
        if (requiresApproval) {
          const required = new ToolError(
            "approval-required",
            "Tool execution requires validated approval.",
          );
          if (!options.validateApproval) throw required;
          await allowed(options.validateApproval, authorization, required);
        }

        for (let attempt = 1; ; attempt++) {
          signal.throwIfAborted();
          let output;
          try {
            output = await tool.execute(input, context);
          } catch (error) {
            signal.throwIfAborted();
            if (
              !(error instanceof RetryableToolError) ||
              attempt > tool.maxRetries
            ) {
              throw new ToolError("execution-failed", "Tool handler failed.");
            }
            trace({
              ...identity,
              type: "tool.retrying",
              nextAttempt: attempt + 1,
            });
            // An immediate transient failure must still give the timeout timer a turn.
            await new Promise<void>((resolve) => setTimeout(resolve, 0));
            continue;
          }
          signal.throwIfAborted();
          return tool.validateOutput(output);
        }
      });

      signal.throwIfAborted();
      trace({ ...identity, type: "tool.completed", durationMs: duration() });
      return result;
    } catch (error) {
      const failure = signal.aborted
        ? signal.reason === timedOut
          ? timedOut
          : new ToolError("cancelled", "Tool execution was cancelled.")
        : error instanceof ToolError
          ? error
          : new ToolError("execution-failed", "Tool execution failed.");
      trace({
        ...identity,
        type: "tool.failed",
        code: failure.code,
        durationMs: duration(),
      });
      throw failure;
    } finally {
      if (timeout !== undefined) clearTimeout(timeout);
    }
  }

  return {
    listTools: () =>
      [...registered].map(([name, tool]) => ({
        name,
        ...structuredClone(tool.metadata),
      })),
    execute(name, input, invocation) {
      // The registered tool validates this output with its own schema before returning it.
      return executeUnknown(name, input, invocation) as Promise<
        ToolOutput<Tools[typeof name]>
      >;
    },
    executeUnknown,
  };
}
