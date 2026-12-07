import type { SendMessageResult } from "@a2a-js/sdk";
import { ClientFactory } from "@a2a-js/sdk/client";
import type { Client } from "@a2a-js/sdk/client";
import type { AgentDefinition } from "@react-agent-runtime/core";

type A2aClient = Pick<
  Client,
  | "getAgentCard"
  | "sendMessage"
  | "sendMessageStream"
  | "getTask"
  | "cancelTask"
  | "resubscribeTask"
>;

export type A2aRequest = Parameters<Client["sendMessage"]>[0];

export interface A2aAdapter extends A2aClient {
  readonly agent: AgentDefinition<A2aRequest, SendMessageResult>;
}

export function adaptA2aClient(client: A2aClient): A2aAdapter {
  const agent: AgentDefinition<A2aRequest, SendMessageResult> = {
    async run({ input, signal }) {
      signal.throwIfAborted();
      const result = await client.sendMessage(input, { signal });
      signal.throwIfAborted();
      return result;
    },
  };

  return {
    agent,
    getAgentCard: client.getAgentCard.bind(client),
    sendMessage: client.sendMessage.bind(client),
    sendMessageStream: client.sendMessageStream.bind(client),
    getTask: client.getTask.bind(client),
    cancelTask: client.cancelTask.bind(client),
    resubscribeTask: client.resubscribeTask.bind(client),
  };
}

export async function connectA2aCard(
  card: Parameters<ClientFactory["createFromAgentCard"]>[0],
  factory: Pick<ClientFactory, "createFromAgentCard"> = new ClientFactory(),
): Promise<A2aAdapter> {
  return adaptA2aClient(await factory.createFromAgentCard(card));
}
