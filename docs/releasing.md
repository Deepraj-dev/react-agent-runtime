# Releasing React Agent Runtime

## Verify the candidate

The public `react-agent-runtime` SDK and its scoped packages use a shared version. The first candidate is `0.1.0`. The workspace root, docs, and Next.js assistant are private applications.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm audit --prod --audit-level high
pnpm release:verify 0.1.0
pnpm exec playwright install chromium
pnpm test:e2e
```

The package check runs `pnpm pack` and inspects the archives generated from the compiled libraries. It checks the license, export targets, dependency ranges, and allowed files. Use `pnpm changeset` for later package changes and `pnpm changeset version` to update package versions and changelogs.

## Publish the SDK for the first time

Once the scoped packages at the same version are public, publish the SDK from a clean checkout of `main`:

```sh
npm whoami
pnpm build
pnpm release:verify 0.1.0
pnpm --filter react-agent-runtime publish --access public
npm view react-agent-runtime@0.1.0 version
```

Install `react-agent-runtime@0.1.0` in a fresh React project and try an import from the main entry point and a feature subpath.

## Stage and approve npm packages

Confirm publish access to the `@react-agent-runtime` npm scope before the first release. A package lookup returning 404 establishes that the package was unavailable to the querying client. Scope ownership and publishing rights are checked separately.

Set up the release workflow's `npm` GitHub environment and the npm trusted publisher for each package that supports it. Use owner `Deepraj-dev`, repository `react-agent-runtime`, and workflow `release.yml`. For a first publication that cannot use an existing trusted publisher, follow [npm's first-time scoped release instructions](https://docs.npmjs.com/creating-and-publishing-scoped-public-packages/) using a maintainer account with the proper scope rights. Then configure trusted publishing for subsequent releases.

Run **Stage npm release** from `main` with the version in the package manifests. It runs the checks again and requests staging through [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/). Approve the staged packages with a maintainer account before announcing the version. Verify installation and the core and React imports from a fresh consumer after approval.

## Deploy the documentation site

The [GitHub Pages workflow](../.github/workflows/pages.yml) builds and deploys the docs from `main`. It reads the site's repository path from GitHub Pages, exports static pages, and uploads the resulting `apps/docs/out` directory. You can also run the workflow manually from the Actions tab.

The docs and playground use local fixtures and do not require a provider key. The standalone Next.js assistant is separate. Its [setup guide](nextjs-example.md) describes server credentials and the authentication and rate limiting needed before public deployment.
