import { StreamProtocolError } from "./contracts.js";

export async function* readChunks<Chunk>(
  stream: ReadableStream<Chunk>,
  signal: AbortSignal,
): AsyncGenerator<Chunk> {
  const reader = stream.getReader();
  let exhausted = false;
  let cancelled = false;

  function cancel(reason?: unknown) {
    if (cancelled) return;
    cancelled = true;
    void reader.cancel(reason).catch(() => {});
  }

  function onAbort() {
    cancel(signal.reason);
  }

  try {
    signal.throwIfAborted();
    signal.addEventListener("abort", onAbort, { once: true });

    while (true) {
      const chunk = await reader.read();
      signal.throwIfAborted();
      if (chunk.done) {
        exhausted = true;
        return;
      }
      yield chunk.value;
      signal.throwIfAborted();
    }
  } finally {
    signal.removeEventListener("abort", onAbort);
    if (!exhausted) cancel(signal.aborted ? signal.reason : undefined);
    reader.releaseLock();
  }
}

export async function* readLines(
  stream: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  maxLength: number,
): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let pending = "";
  let skipLineFeed = false;

  function* split(chunk: string): Generator<string> {
    if (chunk.length === 0) return;
    let start = skipLineFeed && chunk[0] === "\n" ? 1 : 0;
    skipLineFeed = false;

    const endings = /\r\n?|\n/g;
    endings.lastIndex = start;
    for (
      let ending = endings.exec(chunk);
      ending;
      ending = endings.exec(chunk)
    ) {
      const part = chunk.slice(start, ending.index);
      if (pending.length + part.length > maxLength) {
        throw new StreamProtocolError(
          "Stream line exceeds its configured limit.",
        );
      }
      const line = pending + part;
      pending = "";
      start = endings.lastIndex;
      skipLineFeed = ending[0] === "\r" && start === chunk.length;
      signal.throwIfAborted();
      yield line;
    }

    if (pending.length + chunk.length - start > maxLength) {
      throw new StreamProtocolError(
        "Stream line exceeds its configured limit.",
      );
    }
    pending += chunk.slice(start);
  }

  for await (const bytes of readChunks(stream, signal)) {
    yield* split(decoder.decode(bytes, { stream: true }));
  }
  yield* split(decoder.decode());
  signal.throwIfAborted();
  if (pending.length > 0) yield pending;
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw new StreamProtocolError("Stream frame is not valid JSON.", {
      cause: error,
    });
  }
}
