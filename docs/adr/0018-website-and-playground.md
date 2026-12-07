# ADR 0018 — Serve repository guides and a local playground

The Next.js application has separate entry points for the landing page, documentation, and playground. Documentation pages render the relevant README sections and repository guides during the build. The search index is generated from the same content and loads when search is opened. Code blocks use a server-side syntax highlighter and a client-side copy button.

The playground uses fixture providers and in-memory adapters. Its controls exercise the runtime APIs for streaming, tool approvals, retrieval, workflow checkpoints, state transactions, and DevTools. The mock workflow and approval actions affect page-local state. The website does not ask for model credentials.

The site uses a shared palette and original orbital branding with self-hosted fonts, icons, and reduced-motion support. The host owns deployment.
