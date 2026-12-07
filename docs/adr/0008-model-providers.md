# ADR 0008 — Configure model instances on the server

Model providers expose capabilities by registered model ID. A model route selects an explicit primary and optional ordered fallbacks. Generation and embeddings use independent routes. The provider package defines neutral types and a core agent adapter. It stays independent of Vercel AI SDK and vendor SDKs.

The Vercel AI SDK adapter accepts model instances from the host application. The host chooses a compatible provider SDK or custom model implementation, supplies credentials from server-side configuration, and selects allowed models. The adapter exports an implementation under the Node.js condition and blocks the browser export condition. The React docs demo keeps using its local mock runtime.

Retryable provider failures and rate limits can move to the next configured model. SDK retries are opt-in, and they run within each provider before registry fallback. A stream that has emitted output remains bound to its chosen model. Browser transports and the SDK stream have separate consumption APIs. An application can frame provider events with the streaming package when exposing them to a frontend.

SDK failures are normalized before crossing the provider boundary. The adapter exposes normalized usage without raw provider error bodies or model metadata. Estimates use caller-supplied input and output rates and require both token counts. They represent a simple linear estimate and omit cache discounts and provider-specific charges.
