/** Default event type of server-sent events; the backend's heartbeat comes as its own type. */
const DEFAULT_EVENT = "message";
/** One event is small (a batch of states at most); a stream that never ends a line is cut. */
export const MAX_PENDING_CHARS = 1024 * 1024;

/**
 * Reads a server-sent events stream piece by piece, as `EventSource` does for the app in HA: calls
 * `onMessage` with the data of every default event, ignores other types (heartbeat), comments and
 * `id`/`retry` lines. For the live stream in the container, which must send a header and therefore
 * reads the stream with `fetch` (docs/features/docker-login.md).
 */
export function createSseParser(onMessage: (data: string) => void): {
  push: (chunk: string) => void;
} {
  let pending = "";
  let eventType = DEFAULT_EVENT;
  let dataLines: string[] = [];

  function dispatch(): void {
    if (dataLines.length > 0 && eventType === DEFAULT_EVENT) onMessage(dataLines.join("\n"));
    eventType = DEFAULT_EVENT;
    dataLines = [];
  }

  function readLine(line: string): void {
    if (line === "") {
      dispatch();
      return;
    }
    if (line.startsWith(":")) return;

    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);

    if (field === "data") dataLines.push(value);
    else if (field === "event") eventType = value || DEFAULT_EVENT;
  }

  function push(chunk: string): void {
    pending += chunk;
    // A trailing "\r" may still become "\r\n" with the next piece: kept back, else the line
    // break would count twice and end the event early.
    const heldBack = pending.endsWith("\r") ? "\r" : "";
    const lines = pending.slice(0, pending.length - heldBack.length).split(/\r\n|\r|\n/);
    pending = (lines.pop() ?? "") + heldBack;
    for (const line of lines) readLine(line);
    if (pending.length > MAX_PENDING_CHARS) {
      pending = "";
      dataLines = [];
      eventType = DEFAULT_EVENT;
    }
  }

  return { push };
}
