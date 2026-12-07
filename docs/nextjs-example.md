# Full Next.js project

Build a streaming assistant with a React form, a Next.js API route, and an OpenAI model connected through React Agent Runtime. The example is in [examples/nextjs-assistant](examples/nextjs-assistant) and uses the runtime packages from this workspace.

## Run the project

Use Node.js 24 or newer and pnpm 12.10.1. From the repository root:

```sh
pnpm install --frozen-lockfile
cp examples/nextjs-assistant/.env.example examples/nextjs-assistant/.env.local
```

Edit `examples/nextjs-assistant/.env.local`. Set `OPENAI_API_KEY` to your key and `OPENAI_TEXT_MODEL` to an OpenAI chat model available to your account. Keep the key in this server environment file.

Then build the runtime packages and start the example:

```sh
pnpm exec turbo run build --filter=@react-agent-runtime/nextjs-assistant^...
pnpm --filter @react-agent-runtime/nextjs-assistant dev
```

Open [http://localhost:3001](http://localhost:3001), send a prompt, and watch the response arrive in chunks. Click **Stop** while the response is streaming to cancel the request and retain the text already displayed.

## Follow a request

1. The React form sends a JSON prompt to `POST /api/assistant` and reads the response as a UTF-8 stream.
2. The route validates the prompt, configures the provider with the server’s OpenAI credentials, and starts an agent run with a timeout.
3. Text deltas flow from the provider adapter through the route to the browser. The Stop button aborts the browser request, and the cancellation signal reaches the model stream.

This local example uses your provider account. Add authentication and per-user rate limits before exposing the route publicly. For ordered event streams with reconnection, follow the [streaming guide](/docs/streaming). To add interactive tool review, follow the [human approvals guide](/docs/approvals).

## Project files

Each file below shows the source used by the runnable workspace example. Next.js generates `next-env.d.ts` on the first build or dev start.
