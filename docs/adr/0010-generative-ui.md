# ADR 0010 — Render registered components from versioned UI documents

Applications register React components with synchronous Zod prop schemas. The registry provides JSON Schema descriptors for model-facing discovery. The root package validates and updates document data. The React subpath renders validated documents. The registry owns executable component implementations, and wire data references them by identifier.

Validation checks the document version, component availability, allowed component IDs, child placement, unique node IDs, and document size. Wire fields must be plain data properties. Props are copied and frozen as JSON-compatible values before and after schema validation. React control props, raw HTML props, event-handler keys, and prototype keys are reserved. Registered components treat model text as data. Applications own validation for any domain-specific props that affect URLs, markup, or actions.

Documents start at revision zero. An update targets a node ID and the current revision, replaces that node with a validated subtree retaining its ID, and advances the revision. Whole-tree checks still apply after a patch. Unchanged branches retain their references, allowing the renderer to keep component state and skip renders for stable branches.

The React renderer verifies that it received a document validated by the package instance. Client rendering errors fall back at the affected node. Server rendering errors follow the host framework's error handling. Pass wire JSON across React Server Component boundaries and build the validated document within the client component. The docs demo uses fixtures to show rendering and incremental updates without model credentials.
