# Security

Keep credentials, authorization, and side effects in the server application. Treat prompts, retrieved content, model output, and tool results as untrusted input.

## Provider credentials and request limits

- Load provider API keys from the server environment or a secrets manager. Keep them out of browser bundles, Web Storage, public environment variables, and logs.
- Authenticate provider-backed endpoints and enforce quotas or rate limits per user or tenant. Bound prompt size, output tokens, workflow step counts, and request timeouts.
- Propagate cancellation into model and tool calls so abandoned requests can stop upstream work. Return stable, useful error messages to the client and retain sensitive diagnostic detail on the server.

See the [Next.js project](/docs/nextjs-example) and the [OWASP Secrets Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html).

## Tool authorization and approvals

- Derive actor and reviewer identities from the server session. Check both the action and the resource it targets before reading or writing data. Deny access when you cannot verify permission.
- Use the tool registry to validate model-proposed inputs and tool outputs. Register only the tools the workflow needs, declare their effects, and attach an approval policy to sensitive writes.
- Show reviewers the proposed action and target. Approve the exact, validated proposal. When the action changes, submit a fresh proposal. Use application-level idempotency for effects that a retry could repeat.

See [Human approvals](/docs/approvals) and the [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).

## Retrieved content and generated UI

Use explicit tool allowlists and keep retrieval permissions within the requesting user’s scope. Treat instructions embedded in documents and tool responses as data. Validate the model’s proposed actions in application code before they reach a handler.

Register React components and validate their props through `parseUiDocument` and app-defined schemas. Restrict model output to an allowlist of approved component IDs. Render retrieved text and model messages as text or sanitized Markdown.

See [Generative UI](/docs/generative-ui) and the [OWASP MCP Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/MCP_Security_Cheat_Sheet).

## Recordings and audit history

The DevTools recorder stores redacted event metadata and numeric summaries. Replay reads the recording without rerunning tools or calling providers. Restrict access to workflow state and exported recordings, set retention appropriate to your users, and keep raw prompts, credentials, and private tool payloads out of diagnostics.

See [DevTools and replay](/docs/devtools).
