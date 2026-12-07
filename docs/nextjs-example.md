# Full Next.js project

Build a streaming assistant with a React form, a Next.js API route, and an OpenAI model connected through React Agent Runtime. The source is in [examples/nextjs-assistant](examples/nextjs-assistant).

To use only the modules your app needs, see the [individual package examples](/docs/nextjs-packages).

## Run with npm

Use Node.js 24 or newer. Create a TypeScript App Router app with npm:

```sh
npx create-next-app@16.4.5 streaming-assistant --ts --app --use-npm --no-src-dir --no-tailwind --no-cache-components --yes
cd streaming-assistant
```

Install the SDK, OpenAI adapter, and Zod. In an existing Next.js App Router project, start here:

```sh
npm install react-agent-runtime @ai-sdk/openai@4.0.130 zod@4.6.6
```

Copy the example's `app/layout.tsx`, `app/page.tsx`, `app/styles.css`, and `app/api/assistant/route.ts` from the **Project files** section below into your app. If your project uses `src/app`, put them there. Use the `package.json` and TypeScript configuration created by your Next.js project.

Create `.env.local` at the project root using the example's environment file. Set `OPENAI_API_KEY` and `OPENAI_TEXT_MODEL`.

```sh
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), send a prompt, and watch the response stream. **Stop** cancels the request and keeps the text already displayed.

## Run from the repository

Use Node.js 24 or newer and pnpm 12.10.1.

```sh
git clone https://github.com/Deepraj-dev/react-agent-runtime.git
cd react-agent-runtime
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

Use these application and environment files with either setup. Next.js generates `next-env.d.ts` on the first build or dev start.
