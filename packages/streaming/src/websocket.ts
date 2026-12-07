import {
  assertInteger,
  StreamInterruptedError,
  StreamProtocolError,
} from "./contracts.js";
import type { StreamConnection, StreamTransport } from "./contracts.js";
import { parseJson, readChunks } from "./readable.js";

export interface WebSocketTransportOptions {
  readonly maxBufferedMessages?: number;
  readonly maxFrameLength?: number;
}

export function createWebSocketTransport(
  connect: (connection: StreamConnection) => WebSocket,
  options: WebSocketTransportOptions = {},
): StreamTransport {
  const { maxBufferedMessages = 64, maxFrameLength = 1_048_576 } = options;
  assertInteger("maxBufferedMessages", maxBufferedMessages, 1);
  assertInteger("maxFrameLength", maxFrameLength, 1);

  return async function* (connection) {
    connection.signal.throwIfAborted();
    const socket = connect(connection);
    let disconnect: () => void;
    const stream = new ReadableStream<string>(
      {
        start(controller) {
          function finish(error?: Error) {
            disconnect();
            if (error) controller.error(error);
            else controller.close();
          }

          function onMessage(event: MessageEvent<unknown>) {
            if (
              typeof event.data !== "string" ||
              event.data.length > maxFrameLength
            ) {
              finish(
                new StreamProtocolError(
                  "WebSocket message must be a bounded JSON text frame.",
                ),
              );
            } else if (
              controller.desiredSize !== null &&
              controller.desiredSize <= 0
            ) {
              finish(
                new StreamInterruptedError("WebSocket receive buffer is full."),
              );
            } else {
              controller.enqueue(event.data);
            }
          }

          function onClose(event: CloseEvent) {
            finish(
              event.code === 1000
                ? undefined
                : new StreamInterruptedError(
                    `WebSocket closed with code ${event.code}.`,
                  ),
            );
          }

          function onError() {
            finish(new StreamInterruptedError("WebSocket transport failed."));
          }

          disconnect = () => {
            socket.removeEventListener("message", onMessage);
            socket.removeEventListener("close", onClose);
            socket.removeEventListener("error", onError);

            // CLOSING and CLOSED sockets already have a close handshake or are closed.
            if (socket.readyState < 2) socket.close();
          };

          socket.addEventListener("message", onMessage);
          socket.addEventListener("close", onClose);
          socket.addEventListener("error", onError);
          if (socket.readyState >= 2) onError();
        },
        cancel() {
          disconnect();
        },
      },
      { highWaterMark: maxBufferedMessages },
    );

    for await (const message of readChunks(stream, connection.signal)) {
      yield parseJson(message);
    }
  };
}
