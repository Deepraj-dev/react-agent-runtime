import type {
  CallToolResult,
  Client,
  ConnectOptions,
  Transport,
} from "@modelcontextprotocol/client";
import { defineTool, ToolError } from "@react-agent-runtime/tools";
import type {
  Tool,
  ToolDefinition,
  ToolEffect,
} from "@react-agent-runtime/tools";
import type { z } from "zod";

export interface McpAllowlist {
  readonly tools?: readonly string[];
  readonly resources?: readonly string[];
  readonly prompts?: readonly string[];
}

export interface McpToolOptions<
  Input extends z.ZodType<Record<string, unknown>>,
  Output extends z.ZodType,
> extends Omit<ToolDefinition<Input, Output>, "execute" | "effect"> {
  readonly effect: ToolEffect;
  readonly mapResult: (
    result: CallToolResult,
  ) => z.input<Output> | PromiseLike<z.input<Output>>;
}

export interface McpConnection extends Pick<
  Client,
  | "close"
  | "listTools"
  | "listResources"
  | "listPrompts"
  | "readResource"
  | "getPrompt"
> {
  readonly capabilities: Client["getServerCapabilities"];
  defineTool<
    Input extends z.ZodType<Record<string, unknown>>,
    Output extends z.ZodType,
  >(
    remoteName: string,
    options: McpToolOptions<Input, Output>,
  ): Tool<z.input<Input>, z.output<Output>>;
}

const connectionTokens = new WeakMap<Client, symbol>();

function requireAllowed(allowed: ReadonlySet<string>, key: string): void {
  if (!allowed.has(key))
    throw new ToolError(
      "permission-denied",
      "This MCP capability is not allowed.",
    );
}

export async function connectMcp(
  client: Client,
  transport: Transport,
  allow: McpAllowlist,
  options?: ConnectOptions,
): Promise<McpConnection> {
  if (client.transport)
    throw new TypeError("The MCP client already has a transport.");

  const tools = new Set(allow.tools);
  const resources = new Set(allow.resources);
  const prompts = new Set(allow.prompts);
  const token = Symbol();
  connectionTokens.set(client, token);

  function ownsTransport(): boolean {
    return (
      connectionTokens.get(client) === token && client.transport === transport
    );
  }

  try {
    await client.connect(transport, options);
  } catch (error) {
    if (ownsTransport()) await client.close().catch(() => {});
    throw error;
  }

  let closing: Promise<void> | undefined;

  function assertActive(): void {
    if (closing || !ownsTransport())
      throw new ToolError("execution-failed", "The MCP connection is closed.");
  }

  return {
    close() {
      closing ??= Promise.resolve().then(() => {
        if (ownsTransport()) return client.close();
      });
      return closing;
    },
    capabilities() {
      assertActive();
      return client.getServerCapabilities();
    },
    async listTools(...args: Parameters<Client["listTools"]>) {
      assertActive();
      const result = await client.listTools(...args);
      return {
        ...result,
        tools: result.tools.filter(({ name }) => tools.has(name)),
      };
    },
    async listResources(...args: Parameters<Client["listResources"]>) {
      assertActive();
      const result = await client.listResources(...args);
      return {
        ...result,
        resources: result.resources.filter(({ uri }) => resources.has(uri)),
      };
    },
    async listPrompts(...args: Parameters<Client["listPrompts"]>) {
      assertActive();
      const result = await client.listPrompts(...args);
      return {
        ...result,
        prompts: result.prompts.filter(({ name }) => prompts.has(name)),
      };
    },
    async readResource(...args: Parameters<Client["readResource"]>) {
      assertActive();
      requireAllowed(resources, args[0].uri);
      return client.readResource(...args);
    },
    async getPrompt(...args: Parameters<Client["getPrompt"]>) {
      assertActive();
      requireAllowed(prompts, args[0].name);
      return client.getPrompt(...args);
    },
    defineTool<
      Input extends z.ZodType<Record<string, unknown>>,
      Output extends z.ZodType,
    >(
      remoteName: string,
      { mapResult, ...definition }: McpToolOptions<Input, Output>,
    ) {
      assertActive();
      requireAllowed(tools, remoteName);
      if (!definition.effect)
        throw new TypeError("An MCP tool requires an explicit effect.");

      return defineTool({
        ...definition,
        async execute(input, { signal }) {
          assertActive();
          const result = await client.callTool(
            { name: remoteName, arguments: input },
            { signal },
          );
          signal.throwIfAborted();
          if (result.isError)
            throw new ToolError(
              "execution-failed",
              "The MCP tool reported an error.",
            );
          return mapResult(result);
        },
      });
    },
  };
}
