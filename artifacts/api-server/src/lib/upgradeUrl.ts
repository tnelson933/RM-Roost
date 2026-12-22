import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";

/**
 * The address of a WebSocket request, or null after closing the connection when it
 * isn't one. Anyone can send any text here, and an error thrown while handling an
 * upgrade stops the whole server: "GET //" did.
 */
export function upgradeUrl(req: IncomingMessage, socket: Duplex): URL | null {
  try {
    return new URL(req.url ?? "", "http://relay");
  } catch {
    socket.destroy();
    return null;
  }
}
