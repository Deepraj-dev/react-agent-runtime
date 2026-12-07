export interface StreamConnection {
  readonly afterSequence: number;
  readonly signal: AbortSignal;
  /** Mark this connection as final, even if the stream ends before completion. */
  readonly stopRetrying?: () => void;
}

export type StreamTransport = (
  connection: StreamConnection,
) => AsyncIterable<unknown>;

export interface SequencedEvent {
  readonly sequence: number;
}

export interface ReconnectOptions {
  readonly maxRetries?: number;
  readonly baseDelayMs?: number;
  readonly maxDelayMs?: number;
}

export interface OrderedStreamOptions<Event extends SequencedEvent> {
  readonly decode: (value: unknown) => Event;
  readonly isComplete?: (event: Event) => boolean;
  readonly signal?: AbortSignal;
  readonly afterSequence?: number;
  readonly maxBufferedEvents?: number;
  readonly reconnect?: ReconnectOptions;
}

export class StreamProtocolError extends Error {
  override readonly name = "StreamProtocolError";
}

export class StreamInterruptedError extends Error {
  override readonly name = "StreamInterruptedError";
}

export function assertInteger(
  name: string,
  value: number,
  min: number,
  max = Number.MAX_SAFE_INTEGER,
): void {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be an integer from ${min} to ${max}.`);
  }
}
