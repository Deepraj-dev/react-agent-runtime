/* global AbortController, Event, EventTarget, MessageEvent, ReadableStream, Response, TextEncoder, queueMicrotask */

import {
  createFetchTransport,
  createWebSocketTransport,
  readOrderedStream,
  StreamInterruptedError,
  StreamProtocolError,
} from "@react-agent-runtime/streaming";
import { describe, expect, it, vi } from "vitest";

const encoder = new TextEncoder();
const decode = (value) => value;
const noDelay = { baseDelayMs: 0 };
const collect = (stream) => Array.fromAsync(stream);

function frame(sequence, text = String(sequence)) {
  return { sequence, text };
}

function response(contentType, chunks) {
  const body = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(
          typeof chunk === "string" ? encoder.encode(chunk) : chunk,
        );
      }
      controller.close();
    },
  });
  return new Response(body, { headers: { "Content-Type": contentType } });
}

class TestSocket extends EventTarget {
  readyState = 1;
  close = vi.fn(() => {
    this.readyState = 3;
  });

  message(value) {
    this.dispatchEvent(
      new MessageEvent("message", { data: JSON.stringify(value) }),
    );
  }

  end(code) {
    this.readyState = 3;
    const event = new Event("close");
    Object.defineProperty(event, "code", { value: code });
    this.dispatchEvent(event);
  }
}

describe("ordered streams", () => {
  it("reorders events, suppresses duplicates and applies the decoder", async () => {
    const transport = async function* () {
      yield frame(2);
      yield frame(2, "replacement");
      yield frame(1);
      yield frame(1, "replay");
      yield frame(3);
    };

    await expect(
      collect(
        readOrderedStream(transport, {
          decode: ({ sequence, text }) => ({ sequence, text: `event ${text}` }),
        }),
      ),
    ).resolves.toEqual([
      frame(1, "event 1"),
      frame(2, "event 2"),
      frame(3, "event 3"),
    ]);
  });

  it("reopens from the last delivered event and preserves buffered events", async () => {
    const transport = vi.fn(async function* ({ afterSequence }) {
      if (afterSequence === 0) {
        yield frame(1);
        yield frame(3);
        throw new Error("connection lost");
      }
      yield frame(1, "duplicate");
      yield frame(2);
      yield frame(3, "duplicate");
      yield frame(4);
    });

    await expect(
      collect(readOrderedStream(transport, { decode, reconnect: noDelay })),
    ).resolves.toEqual([frame(1), frame(2), frame(3), frame(4)]);
    expect(
      transport.mock.calls.map(([connection]) => connection.afterSequence),
    ).toEqual([0, 1]);
  });

  it("retries an incomplete EOF and stops immediately after the terminal event", async () => {
    const closed = vi.fn();
    const transport = vi.fn(async function* ({ afterSequence }) {
      if (afterSequence === 0) {
        yield frame(1);
        return;
      }
      try {
        yield frame(2, "completed");
        throw new Error("trailing bytes must not be read");
      } finally {
        closed();
      }
    });

    await expect(
      collect(
        readOrderedStream(transport, {
          decode,
          isComplete: (event) => event.text === "completed",
          reconnect: noDelay,
        }),
      ),
    ).resolves.toEqual([frame(1), frame(2, "completed")]);
    expect(closed).toHaveBeenCalledOnce();
    expect(transport).toHaveBeenCalledTimes(2);
  });

  it("does not reconnect after consumer close even when transport cleanup fails", async () => {
    const failure = new Error("transport cleanup failed");
    const transport = vi.fn(() => ({
      [Symbol.asyncIterator]() {
        let delivered = false;
        return {
          next: async () => {
            if (delivered) return { done: true };
            delivered = true;
            return { done: false, value: frame(1) };
          },
          return: async () => {
            throw failure;
          },
        };
      },
    }));
    const stream = readOrderedStream(transport, { decode, reconnect: noDelay });

    await expect(stream.next()).resolves.toEqual({
      done: false,
      value: frame(1),
    });
    await expect(stream.return()).rejects.toBe(failure);
    expect(transport).toHaveBeenCalledOnce();
  });

  it("reports a missing sequence after retry exhaustion", async () => {
    const transport = vi.fn(async function* () {
      yield frame(2);
    });

    await expect(
      collect(
        readOrderedStream(transport, {
          decode,
          reconnect: { ...noDelay, maxRetries: 1 },
        }),
      ),
    ).rejects.toThrow("before sequence 1");
    expect(transport).toHaveBeenCalledTimes(2);
  });

  it("rejects a malformed sequence and a full reorder buffer without retrying", async () => {
    const invalid = vi.fn(async function* () {
      yield frame(1.5);
    });
    await expect(
      collect(readOrderedStream(invalid, { decode })),
    ).rejects.toBeInstanceOf(StreamProtocolError);
    expect(invalid).toHaveBeenCalledOnce();

    const overflows = vi.fn(async function* () {
      yield frame(3);
      yield frame(2);
    });
    await expect(
      collect(readOrderedStream(overflows, { decode, maxBufferedEvents: 1 })),
    ).rejects.toThrow("buffer is full");
    expect(overflows).toHaveBeenCalledOnce();
  });

  it("stops immediately if the completion callback fails", async () => {
    const transport = vi.fn(async function* () {
      yield frame(1);
    });
    const failure = new Error("invalid completion");
    await expect(
      collect(
        readOrderedStream(transport, {
          decode,
          isComplete: () => {
            throw failure;
          },
        }),
      ),
    ).rejects.toMatchObject({ name: "StreamProtocolError", cause: failure });
    expect(transport).toHaveBeenCalledOnce();
  });

  it("uses exponential backoff capped at the configured maximum", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const connect = vi.fn(() => {
        throw new Error("offline");
      });
      const outcome = collect(
        readOrderedStream(connect, {
          decode,
          reconnect: { maxRetries: 3, baseDelayMs: 10, maxDelayMs: 15 },
        }),
      );
      const failure = expect(outcome).rejects.toThrow("offline");
      await vi.advanceTimersByTimeAsync(9);
      expect(connect).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(connect).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(14);
      expect(connect).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(connect).toHaveBeenCalledTimes(3);
      await vi.advanceTimersByTimeAsync(15);
      expect(connect).toHaveBeenCalledTimes(4);
      await failure;
    } finally {
      vi.useRealTimers();
    }
  });

  it("cancels during retry delay and never starts another attempt", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const controller = new AbortController();
      const transport = vi.fn(() => {
        throw new Error("offline");
      });
      const outcome = collect(
        readOrderedStream(transport, { decode, signal: controller.signal }),
      );
      const failure = expect(outcome).rejects.toBe("stop");
      await vi.advanceTimersByTimeAsync(0);
      controller.abort("stop");
      await failure;
      await vi.runAllTimersAsync();
      expect(transport).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Fetch transports", () => {
  it("parses SSE comments, UTF-8 split across bytes, and multiline data with mixed newlines", async () => {
    const bytes = encoder.encode(
      '\uFEFF: heartbeat\r\nid: 1\r\ndata: { "sequence": 1,\r\ndata: "text": "café" }\r\n\r\n' +
        'data: {"sequence": 2, "text": "done"}\r\r' +
        'data: {"sequence": 3, "text": "unterminated"}',
    );

    const fetch = vi.fn(async () =>
      response(
        "text/event-stream; charset=utf-8",
        Array.from(bytes, (byte) => Uint8Array.of(byte)),
      ),
    );
    const transport = createFetchTransport("/events", { format: "sse", fetch });

    await expect(
      collect(readOrderedStream(transport, { decode })),
    ).resolves.toEqual([frame(1, "café"), frame(2, "done")]);
    expect(fetch.mock.calls[0][1].headers.get("Accept")).toBe(
      "text/event-stream",
    );
  });

  it("reads NDJSON across chunks and resumes Fetch from the last sequence", async () => {
    const fetch = vi
      .fn()
      .mockImplementationOnce(async () =>
        response("application/x-ndjson", [
          '{"sequence":1,',
          '"text":"first"}\n',
        ]),
      )
      .mockImplementationOnce(async () =>
        response("application/x-ndjson", [
          '\n{"sequence":1,"text":"duplicate"}\r\n{"sequence":2,"text":"done"}',
        ]),
      );
    const transport = createFetchTransport("/events", {
      format: "ndjson",
      fetch,
    });

    await expect(
      collect(
        readOrderedStream(transport, {
          decode,
          isComplete: (event) => event.text === "done",
          reconnect: noDelay,
        }),
      ),
    ).resolves.toEqual([frame(1, "first"), frame(2, "done")]);
    expect(fetch.mock.calls[0][1].method).toBe("GET");
    expect(fetch.mock.calls[1][1].headers.get("Last-Event-ID")).toBe("1");
  });

  it("retries temporary HTTP failures but rejects unexpected content types", async () => {
    const retry = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockImplementationOnce(async () =>
        response("text/event-stream", ['data: {"sequence":1}\n\n']),
      );
    const failed = vi.fn(
      async () => new Response("gateway page", { status: 200 }),
    );
    await expect(
      collect(
        readOrderedStream(
          createFetchTransport("/events", {
            format: "sse",
            fetch: retry,
          }),
          { decode, reconnect: noDelay },
        ),
      ),
    ).resolves.toEqual([{ sequence: 1 }]);
    expect(retry).toHaveBeenCalledTimes(2);
    await expect(
      collect(
        readOrderedStream(
          createFetchTransport("/events", {
            format: "sse",
            fetch: failed,
          }),
          { decode, reconnect: noDelay },
        ),
      ),
    ).rejects.toBeInstanceOf(StreamProtocolError);
    expect(failed).toHaveBeenCalledOnce();
  });

  it("honors HTTP 204 as an instruction to stop reconnecting", async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 204 }));
    const transport = createFetchTransport("/events", { format: "sse", fetch });

    await expect(
      collect(
        readOrderedStream(transport, {
          decode,
          isComplete: () => false,
          reconnect: noDelay,
        }),
      ),
    ).rejects.toThrow("before completion");
    expect(fetch).toHaveBeenCalledOnce();

    await expect(
      collect(readOrderedStream(transport, { decode })),
    ).resolves.toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("rejects oversized SSE frames and malformed NDJSON", async () => {
    const sse = createFetchTransport("/events", {
      format: "sse",
      maxFrameLength: 20,
      fetch: async () =>
        response("text/event-stream", [
          "data: 1234567890\ndata: 1234567890\n\n",
        ]),
    });
    await expect(collect(readOrderedStream(sse, { decode }))).rejects.toThrow(
      "SSE frame exceeds",
    );

    const ndjson = createFetchTransport("/events", {
      format: "ndjson",
      fetch: async () => response("application/x-ndjson", ["{invalid}\n"]),
    });
    await expect(
      collect(readOrderedStream(ndjson, { decode })),
    ).rejects.toThrow("not valid JSON");
  });

  it("cancels an open body and releases its reader when the consumer stops", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('{"sequence":1}\n'));
      },
      cancel,
    });
    const transport = createFetchTransport("/events", {
      format: "ndjson",
      fetch: async () =>
        new Response(body, {
          headers: { "Content-Type": "application/x-ndjson" },
        }),
    });

    for await (const item of readOrderedStream(transport, { decode })) {
      expect(item.sequence).toBe(1);
      break;
    }

    expect(cancel).toHaveBeenCalledOnce();
    expect(body.locked).toBe(false);
  });

  it("cancels an idle Fetch body when the signal aborts", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream({ cancel });
    const controller = new AbortController();
    const fetch = vi.fn(
      async () =>
        new Response(body, {
          headers: { "Content-Type": "text/event-stream" },
        }),
    );
    const transport = createFetchTransport("/events", { format: "sse", fetch });
    const outcome = collect(
      readOrderedStream(transport, { decode, signal: controller.signal }),
    );
    const failure = expect(outcome).rejects.toBe("stop");
    await vi.waitFor(() => expect(body.locked).toBe(true));
    controller.abort("stop");
    await failure;
    expect(cancel).toHaveBeenCalledExactlyOnceWith("stop");
    expect(body.locked).toBe(false);
    expect(fetch).toHaveBeenCalledOnce();
  });
});

describe("WebSocket transport", () => {
  it("reconnects an abnormal close using the last delivered sequence", async () => {
    const first = new TestSocket();
    const second = new TestSocket();
    const connect = vi
      .fn()
      .mockReturnValueOnce(first)
      .mockImplementationOnce(() => {
        queueMicrotask(() => {
          second.message(frame(1));
          second.message(frame(2));
          second.end(1000);
        });
        return second;
      });
    const stream = readOrderedStream(createWebSocketTransport(connect), {
      decode,
      reconnect: noDelay,
    });
    const pending = stream.next();
    first.message(frame(1));
    await expect(pending).resolves.toEqual({ value: frame(1), done: false });
    first.end(1006);

    await expect(collect(stream)).resolves.toEqual([frame(2)]);
    expect(
      connect.mock.calls.map(([connection]) => connection.afterSequence),
    ).toEqual([0, 1]);
  });

  it("bounds the waiting socket messages when the consumer is slow", async () => {
    const socket = new TestSocket();
    const transport = createWebSocketTransport(() => socket, {
      maxBufferedMessages: 1,
    });
    const stream = readOrderedStream(transport, {
      decode,
      reconnect: { maxRetries: 0 },
    });
    const pending = stream.next();
    socket.message(frame(1));
    await pending;
    socket.message(frame(2));
    socket.message(frame(3));

    await expect(stream.next()).rejects.toBeInstanceOf(StreamInterruptedError);
    expect(socket.close).toHaveBeenCalledOnce();
  });

  it("closes the socket on abort without reconnecting", async () => {
    const controller = new AbortController();
    const socket = new TestSocket();
    const connect = vi.fn(() => socket);
    const outcome = collect(
      readOrderedStream(createWebSocketTransport(connect), {
        decode,
        signal: controller.signal,
      }),
    );
    const failure = expect(outcome).rejects.toBe("stop");
    expect(connect).toHaveBeenCalledOnce();
    controller.abort("stop");
    await failure;
    expect(socket.close).toHaveBeenCalledOnce();
    expect(connect).toHaveBeenCalledOnce();
  });
});
