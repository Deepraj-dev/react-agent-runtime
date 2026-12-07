import {
  assertInteger,
  StreamInterruptedError,
  StreamProtocolError,
} from "./contracts.js";
import type {
  OrderedStreamOptions,
  SequencedEvent,
  StreamTransport,
} from "./contracts.js";

const MAX_TIMEOUT = 2_147_483_647;

function pause(delay: number, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  if (delay === 0) return Promise.resolve();

  return new Promise((resolve, reject) => {
    function onAbort() {
      clearTimeout(timer);
      reject(signal.reason);
    }

    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, delay);

    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export async function* readOrderedStream<Event extends SequencedEvent>(
  transport: StreamTransport,
  {
    afterSequence = 0,
    decode,
    isComplete,
    maxBufferedEvents = 64,
    reconnect: { maxRetries = 3, baseDelayMs = 250, maxDelayMs = 4_000 } = {},
    signal = new AbortController().signal,
  }: OrderedStreamOptions<Event>,
): AsyncGenerator<Event> {
  assertInteger("afterSequence", afterSequence, 0);
  assertInteger("maxBufferedEvents", maxBufferedEvents, 0);
  assertInteger("maxRetries", maxRetries, 0);
  assertInteger("baseDelayMs", baseDelayMs, 0, MAX_TIMEOUT);
  assertInteger("maxDelayMs", maxDelayMs, baseDelayMs, MAX_TIMEOUT);

  const buffered = new Map<number, Event>();
  let cursor = afterSequence;
  let complete = false;
  let yielding = false;
  let retryAllowed = true;

  function stopRetrying() {
    retryAllowed = false;
  }

  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    try {
      for await (const frame of transport({
        afterSequence: cursor,
        signal,
        stopRetrying,
      })) {
        signal.throwIfAborted();
        let event: Event;
        try {
          event = decode(frame);
          assertInteger("event.sequence", event.sequence, 1);
        } catch (error) {
          throw new StreamProtocolError("Invalid sequenced stream event.", {
            cause: error,
          });
        }

        const sequence = event.sequence;
        if (sequence <= cursor || buffered.has(sequence)) continue;

        if (sequence > cursor + 1 && buffered.size >= maxBufferedEvents) {
          throw new StreamProtocolError("Out-of-order event buffer is full.");
        }
        buffered.set(sequence, event);

        let next = buffered.get(cursor + 1);
        while (next) {
          try {
            complete = isComplete?.(next) ?? false;
          } catch (error) {
            throw new StreamProtocolError("Stream completion check failed.", {
              cause: error,
            });
          }
          buffered.delete(++cursor);
          yielding = true;
          yield next;
          yielding = false;

          signal.throwIfAborted();
          if (complete) return;
          next = buffered.get(cursor + 1);
        }
      }

      signal.throwIfAborted();
      if (buffered.size > 0)
        throw new StreamInterruptedError(
          `Stream ended before sequence ${cursor + 1} arrived.`,
        );
      if (isComplete)
        throw new StreamInterruptedError("Stream ended before completion.");
      return;
    } catch (error) {
      signal.throwIfAborted();
      // A failure thrown while the consumer closes the iterator must not reopen it.
      if (
        yielding ||
        complete ||
        !retryAllowed ||
        error instanceof StreamProtocolError ||
        attempt >= maxRetries
      )
        throw error;
      const delay =
        baseDelayMs === 0
          ? 0
          : Math.min(baseDelayMs * 2 ** attempt, maxDelayMs);
      await pause(delay, signal);
    }
  }
}
