# ADR 0005 — Keep confirmed and optimistic state in separate snapshots

The state package builds on React Statelane's plain data and per-field ordering model. It runs independently of React and Statelane. The run projection depends on the core lifecycle event types.

The store owns copies of incoming JSON-compatible values and freezes its snapshots. Unchanged branches retain their references. A synchronous batch applies writes immediately and publishes the final visible change once. Selectors use reference equality by default and may supply their own comparator. Derived selectors can memoize their result from a stable input selection.

An optimistic transaction publishes a top-level patch and records its pending write per field. Within each field, the newest pending write is visible. Confirming a write establishes the fallback value and invalidates writes older than it. Rolling back a write removes it and reveals the next pending value or the confirmed value. A direct state update supersedes pending writes on the fields it changes. Multi-field transactions apply and settle in one snapshot update. Settlement is idempotent, and rollback applies to local state only.

Run state is normalized by run ID. A run store observes one runtime from the first event of each run. It applies events in sequence and rejects duplicates, gaps, mismatched identity, and invalid transitions. A gap requires the missing events to be provided in order. Run snapshots include identifiers and lifecycle status. Application event transport, persistence, and React hooks are outside this stage.
