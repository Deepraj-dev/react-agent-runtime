# ADR 0009 — Validate and authorize tool calls at the registry

Tool definitions pair Zod input and output schemas with a handler. Handlers receive parsed inputs and return values that the registry validates before returning to the caller. Model-facing discovery emits Draft 7 JSON Schema for the input. A tool whose input cannot be represented in that format fails during definition. The server-side AI SDK bridge exposes only host-allowlisted names and sends execution back through the registry.

The registry validates and detaches the input, checks authorization, and validates approval before running the handler. Writes require a host authorization policy. Destructive tools always require approval, and other tools may opt in. An approval policy should bind its decision to the authenticated actor, tool, and proposed input. Policy callbacks are trusted host code and should treat request data as read-only. A separate approval coordinator and durable approval records come later.

Execution accepts an abort signal and an optional per-tool timeout. A cancelled call ignores a late result. Handlers own cooperation with their signal and the outcome of any external effect already started. Explicit transient handler errors can trigger configured retries for read-only tools. Write handlers execute at most once per registry invocation. Applications own idempotency across repeated invocations at the boundary where writes take effect.

Trace events carry the execution ID, tool name, effect, optional run ID, and outcome metadata. Credentials, inputs, outputs, actor IDs, and raw errors stay out of traces. The registry emits traces to a host observer. Durable history, dependency scheduling, and protocol adapters are separate stages.
