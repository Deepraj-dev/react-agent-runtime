# ADR 0003 — Keep provider execution and credentials on the server

The host application owns authentication, authorization, credentials, and privileged execution. A Next.js example will use route handlers for that boundary. Transport events and serializable request contracts cross into React.

Integrations depend on core contracts. The core runtime and mock execution will work without vendor accounts. An adapter is responsible for mapping its provider or protocol errors, capabilities, and events to the runtime model.
