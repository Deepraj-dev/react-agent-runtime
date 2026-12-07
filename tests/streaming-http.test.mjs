import { once } from "node:events";
import { createServer } from "node:http";
import {
  createFetchTransport,
  readOrderedStream,
} from "@react-agent-runtime/streaming";
import { expect, it } from "vitest";
import { z } from "zod";

const frame = z.object({
  sequence: z.int().positive(),
  text: z.string(),
  done: z.boolean().optional(),
});
const event = (sequence, text, done) =>
  `data: ${JSON.stringify({ sequence, text, done })}\n\n`;

it("resumes an interrupted HTTP response with its last delivered cursor", async () => {
  const cursors = [];
  const server = createServer((request, response) => {
    cursors.push(request.headers["last-event-id"]);
    response.writeHead(200, { "content-type": "text/event-stream" });
    if (cursors.length === 1) {
      response.end(event(1, "first") + event(3, "buffered"));
      return;
    }
    response.end(
      event(1, "duplicate") +
        event(2, "second") +
        event(3, "duplicate") +
        event(4, "last", true),
    );
  });
  const ready = once(server, "listening");
  server.listen(0, "127.0.0.1");
  try {
    await ready;
    const transport = createFetchTransport(
      `http://127.0.0.1:${server.address().port}/stream`,
      { format: "sse" },
    );
    const frames = await Array.fromAsync(
      readOrderedStream(transport, {
        decode: (value) => frame.parse(value),
        isComplete: ({ done }) => done === true,
        reconnect: { maxRetries: 1, baseDelayMs: 0 },
      }),
    );
    expect(cursors).toEqual([undefined, "1"]);
    expect(frames.map(({ text }) => text)).toEqual([
      "first",
      "second",
      "buffered",
      "last",
    ]);
  } finally {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  }
});
