import {
  assertInteger,
  StreamInterruptedError,
  StreamProtocolError,
} from "./contracts.js";
import type { StreamTransport } from "./contracts.js";
import { parseJson, readLines } from "./readable.js";

export interface FetchTransportOptions {
  readonly format: "sse" | "ndjson";
  readonly init?: Omit<RequestInit, "body" | "method" | "signal">;
  readonly fetch?: typeof fetch;
  readonly maxFrameLength?: number;
}

export function createFetchTransport(
  url: string | URL,
  options: FetchTransportOptions,
): StreamTransport {
  const { format, init, maxFrameLength = 1_048_576 } = options;
  const request = options.fetch ?? globalThis.fetch.bind(globalThis);
  const contentType =
    format === "sse" ? "text/event-stream" : "application/x-ndjson";
  assertInteger("maxFrameLength", maxFrameLength, 1);

  return async function* ({ afterSequence, signal, stopRetrying }) {
    signal.throwIfAborted();
    const headers = new Headers(init?.headers);
    headers.set("Accept", contentType);
    if (afterSequence > 0) headers.set("Last-Event-ID", String(afterSequence));
    else headers.delete("Last-Event-ID");

    const response = await request(url, {
      ...init,
      method: "GET",
      headers,
      signal,
    });
    if (signal.aborted) {
      void response.body?.cancel(signal.reason).catch(() => {});
      signal.throwIfAborted();
    }
    if (response.status === 204) {
      stopRetrying?.();
      return;
    }

    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      const message = `Stream request returned HTTP ${response.status}.`;
      if (
        response.status === 408 ||
        response.status === 429 ||
        response.status >= 500
      ) {
        throw new StreamInterruptedError(message);
      }
      throw new StreamProtocolError(message);
    }

    const mime = response.headers
      .get("content-type")
      ?.split(";")[0]
      ?.trim()
      .toLowerCase();
    if (!response.body || mime !== contentType) {
      void response.body?.cancel().catch(() => {});
      throw new StreamProtocolError(
        `Expected a streaming ${contentType} response.`,
      );
    }

    const lines = readLines(response.body, signal, maxFrameLength);
    if (format === "sse") {
      yield* readSseData(lines, maxFrameLength);
    } else {
      for await (const line of lines) {
        if (line.trim()) yield parseJson(line);
      }
    }
  };
}

async function* readSseData(
  lines: AsyncIterable<string>,
  maxLength: number,
): AsyncGenerator<unknown> {
  let data: string[] = [];
  let length = 0;

  for await (const line of lines) {
    if (line === "") {
      if (data.length === 0) continue;
      const frame = data.join("\n");
      data = [];
      length = 0;
      yield parseJson(frame);
      continue;
    }

    const separator = line.indexOf(":");
    const field = separator < 0 ? line : line.slice(0, separator);
    if (field !== "data") continue;

    const content = separator < 0 ? "" : line.slice(separator + 1);
    const value = content.startsWith(" ") ? content.slice(1) : content;
    length += value.length + (data.length === 0 ? 0 : 1);
    if (length > maxLength)
      throw new StreamProtocolError("SSE frame exceeds its configured limit.");
    data.push(value);
  }
}
