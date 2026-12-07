# Contributing

Use Node.js 24 and the pnpm version pinned in `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm exec playwright install chromium
pnpm test:e2e
```

Keep runtime packages independent of the docs and example apps. Update the relevant guide and tests when you change a public contract. Add a changeset with `pnpm changeset` when a change affects a published package.

Use the pull request template to describe the behavior change and the checks you ran. See [SECURITY.md](SECURITY.md) for private reporting.
