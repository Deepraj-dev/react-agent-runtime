export const troubleshooting = `## The site or examples cannot find a workspace package

Install from the repository root with \`pnpm install --frozen-lockfile\`, then use \`pnpm dev\` or \`pnpm build\`. The workspace builds package entry points before building the Next.js site.

## A model call fails in a client component

Keep the provider adapter and credentials on the server. Send only validated inputs and serialized results through a route handler. The playground uses fixtures and needs no server-side key. See [Model providers](/docs/providers).

## A resumed stream repeats an event or misses its terminal frame

Keep sequence numbers stable across reconnects. Make the transport resume from the latest delivered cursor and configure a completion predicate when a terminal event is required. See [Streaming](/docs/streaming).

## An approval is missing after a refresh or restart

The approval queue is in memory. Your execution and review request must reach the same server instance before the pending review expires. A deployed multi-instance service needs a host-managed persistence and routing plan. See [Human approvals](/docs/approvals).

## An imported recording does not show full application data

Recordings contain lifecycle metadata, anonymized IDs, and numeric observations. They can replay the runtime state that was recorded. See [DevTools and replay](/docs/devtools).`;

export const migration = `## Start with a single agent flow

Keep your existing provider credentials and model configuration on the server. Move the code for one agent flow into a runtime agent's run function. Pass the runtime signal through to the provider, and preserve the response shape your application already consumes.

## Connect React to the run lifecycle

Create an agent client once for the relevant provider subtree and replace ad hoc loading flags with the run status. Use a selector when a component only needs one run or field. See [React hooks](/docs/react).

## Move side effects behind tool contracts

Give each tool an input schema, output schema, and declared effect. Add server-side authorization before allowing write tools, and require review where a person needs to approve an operation. See [Typed tools](/docs/tools) and [Human approvals](/docs/approvals).

## Verify the migration with mock data

Exercise cancellation, failed requests, and policy denial with mock providers first. Keep your production endpoint disabled in public examples. A redacted recording can help compare the run lifecycle before and after the migration.`;
