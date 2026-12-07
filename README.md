# React Agent Runtime

An MIT-licensed TypeScript framework in development for agentic React applications. The workspace currently contains the build foundation and a Next.js App Router documentation shell.

## Local development

Use Node.js 24 or newer and pnpm 12.10.1.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm dev
```

The docs shell is available at http://localhost:3000. Run `pnpm build` for the production build.

## Workspace

- `packages/core` owns the framework-independent runtime.
- `packages/react` is the React 19 client entry point.
- `apps/docs` is the Next.js documentation app.
- `tests` verifies the compiled library entry points.
- `docs` contains the [architecture](docs/architecture.md) and [decision records](docs/adr).

The Stage 1 package entry points carry no runtime API. Packages are private during development.
