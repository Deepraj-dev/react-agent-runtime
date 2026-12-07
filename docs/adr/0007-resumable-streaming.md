# ADR 0007 — Keep transport framing separate from ordered delivery

SSE and NDJSON use Fetch and Web Streams to read incrementally. The SSE reader assembles JSON from data lines and accepts comment heartbeats. The NDJSON reader parses one JSON value per nonblank line. The WebSocket reader accepts JSON text messages and caps queued messages since the browser WebSocket API does not expose receive-side backpressure controls. Fetch readers stop pulling while the consumer is paused. All adapters apply a configurable limit to decoded frame length.

The ordered reader accepts an application decoder and expects a contiguous, positive integer sequence per logical stream. It delivers each sequence once, buffers a limited number of out-of-order events, and reconnects from the last delivered sequence. A stream can carry events from multiple runs if the producer gives them one shared transport sequence. A core event can still carry its own per-run sequence in the payload.

Fetch reconnects with `Last-Event-ID` and expects replay from the server. The Fetch adapter uses the decoded sequence as the cursor and leaves native EventSource metadata handling to the host when needed. A WebSocket factory receives the same checkpoint and can put it in its connection or subscription request. Replaying within the reorder window does not require keeping historical events on the client.

A clean EOF completes a stream once there are no gaps, unless an application completion predicate still expects a terminal event. Transient failures are retried with capped exponential backoff and a total retry budget. HTTP 204 and consumer iterator closure stop reconnection. If the server stops before a required terminal event, the reader reports an incomplete stream. Malformed events, oversized frames, and HTTP failures outside the retry policy fail immediately. Aborting stops built-in reads, socket connections, and retry waits. Custom transports must honor the signal while waiting for data.

Stage 5 supplies client-side transport primitives. Hosting a stream, retaining server-side replay data, and connecting provider events to the React UI are separate integration work.
