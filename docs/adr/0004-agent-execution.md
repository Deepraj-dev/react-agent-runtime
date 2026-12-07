# ADR 0004 — Model agent execution as an independent run

An agent is a registered handler that accepts typed input and an execution context. A runtime copies its registry and middleware at construction. Its registered agents share one input and output contract. This lets middleware inspect inputs and return outputs with the same types as handlers. A runtime may host concurrent runs, each with its own cancellation signal and sequence counter.

A run begins in `initializing` and moves to `running` when execution starts. Exactly one terminal transition resolves its result. Failures return the original exception to the run's caller. Lifecycle events carry IDs, event type, and per-run sequence. Observers run independently of execution and their errors cannot alter a run's result. Run IDs are unique within a runtime instance. The caller may attach a session ID for correlation.

Middleware wraps the handler in registration order. A layer may return a result directly, or compose the downstream result by returning or awaiting `next()` once. Middleware and handlers should use the execution signal to cancel pending operations. Runtime cancellation resolves the run immediately and ignores late results. Work already started can only stop if it cooperates with the signal.

Stage 2 keeps events in process. Stream transport, persistent session state, retries, provider calls, approval handling, and other resumable states will build on the run contract in later stages.
