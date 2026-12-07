# ADR 0013 — Adapt retrieval and citations through host-owned providers

The retrieval package defines ranked passages and source locations independently of a vector store. It filters and deduplicates results in provider order. Path-prefix matching respects path segments, and heading-prefix and score filters are optional. Applications choose an authorized index or query scope before retrieval. Metadata filtering is a result-selection feature.

The Markdown adapter takes the Toolkit's public search and answer operations from the host. The Toolkit owns Markdown parsing, index construction, similarity ranking, and citation verification. For filtered searches the adapter asks for a bounded set of candidates before the runtime applies its filters, so a match beyond that window may be omitted. The cited answer operation preserves verified quotes and one-based line ranges. It also supports insufficient-evidence responses.

Prompt preparation passes retrieved excerpts to the context composer as untrusted reference data and returns only the passages that fit the prompt budget. The React hooks use provider interfaces, so browser applications can call their own endpoints. Hooks cancel superseded requests and abort outstanding requests on unmount. The host owns index paths, credentials, and any links used to display sources.
