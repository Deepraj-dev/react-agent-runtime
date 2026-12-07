# ADR 0012 — Scope memory and compose prompts within a token budget

Memory is scoped by owner, agent, and session. Applications resolve authenticated identity before opening a scope. Entries are recorded in append order and timestamped when the storage update runs. A configurable retention limit bounds the visible history and retained records on writes. Expired entries are excluded from reads and are removed on writes or explicit pruning. Clearing bypasses record parsing so a corrupted browser record can still be erased.

The in-memory adapter stores transient history. The opt-in storage adapter persists plain text and is appropriate for non-sensitive data. Its read-modify-write operations run synchronously within one browser context. Cross-tab coordination and concurrent server writers require a host adapter with atomic updates across writers. Server adapters own access control, encryption, retention, and physical deletion for their storage.

Compaction sends an older prefix to a host-provided summarizer and preserves the configured number of recent entries. It replaces that prefix only when the same entries are still present at commit time, preserving concurrent appends and honoring deletions. Summaries inherit the earliest expiry in the summarized history.

The context registry loads explicitly selected sources for a scope. Prompt composition puts application-owned instructions in the system message and encodes the current request, history, and retrieved context as structured text in the user message. Sources and history are reference data from the model's perspective. Tool permissions continue to be enforced by the application.

Prompt composition checks the rendered prompt against an input allowance after reserving space for output. Higher-priority context is considered first. Recent history has priority over older history at the same rank, while retained history is emitted in chronological order. The default counter estimates tokens using UTF-8 bytes. Hosts can supply a model-specific counter and account for provider framing overhead. Semantic retrieval can be plugged in as a context source.
