import { onScopeDispose, readonly, ref, watch, type Ref } from "vue";

import { reportAnswer } from "@/services/authWatch";
import { currentSessionKey, sessionHeaders } from "@/services/sessionKey";
import { createSseParser } from "@/utils/live/sseParser";

/** A new try after the stream ended or was refused; "alle paar Sekunden" (decision 15.12.2026). */
export const LIVE_RETRY_MS = 3_000;
/**
 * The backend sends a heartbeat every 25 s (`live.controller.ts`); after three missed ones the
 * connection is taken as dead and opened again (a sleeping laptop, a proxy that dropped it).
 */
export const LIVE_SILENCE_MS = 75_000;

export type LiveStreamStatus = "CONNECTING" | "OPEN" | "CLOSED";

/**
 * The live stream in HomeAce's own container: what `useEventSource` does for the app in HA, read
 * with `fetch`, because only that carries the key half of the login session (decision 15.12.2026:
 * no exception "cookie only" for the live channel). Every answer goes to the auth watch like an
 * API request's. Tries again every few seconds, also while HA cannot confirm the login; stops while
 * `canConnect` is false (logged out) and starts again with it.
 */
export function useLiveStream({ url, canConnect }: { url: string; canConnect: Ref<boolean> }): {
  data: Readonly<Ref<string | null>>;
  status: Readonly<Ref<LiveStreamStatus>>;
} {
  const data = ref<string | null>(null);
  const status = ref<LiveStreamStatus>("CONNECTING");
  let current: AbortController | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let isDisposed = false;

  function connect(): void {
    clearTimeout(retryTimer);
    current?.abort();
    if (isDisposed || !canConnect.value) {
      status.value = "CLOSED";
      return;
    }

    const stop = new AbortController();
    current = stop;
    status.value = "CONNECTING";
    void read(stop).finally(() => {
      if (current !== stop) return;
      status.value = "CLOSED";
      if (!isDisposed && canConnect.value) retryTimer = setTimeout(connect, LIVE_RETRY_MS);
    });
  }

  async function read(stop: AbortController): Promise<void> {
    let response: Response;
    const sentKey = currentSessionKey();
    try {
      response = await fetch(url, {
        headers: { Accept: "text/event-stream", ...sessionHeaders() },
        cache: "no-store",
        signal: stop.signal,
      });
    } catch {
      return;
    }

    if (!response.ok || !response.body) {
      reportAnswer({ ok: false, messageId: await messageIdOf(response), sentKey });
      return;
    }

    reportAnswer({ ok: true, messageId: null, sentKey });
    status.value = "OPEN";
    await readEvents({ body: response.body, stop });
  }

  async function readEvents({
    body,
    stop,
  }: {
    body: ReadableStream<Uint8Array>;
    stop: AbortController;
  }): Promise<void> {
    const parser = createSseParser((message) => (data.value = message));
    const decoder = new TextDecoder();
    const reader = body.getReader();
    // Cancelling the reader ends a waiting read also where aborting the request does not reach it
    const giveUp = () => {
      stop.abort();
      void reader.cancel().catch(() => undefined);
    };
    let silence = setTimeout(giveUp, LIVE_SILENCE_MS);

    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        clearTimeout(silence);
        silence = setTimeout(giveUp, LIVE_SILENCE_MS);
        parser.push(decoder.decode(value, { stream: true }));
      }
    } catch {
      // Aborted or dropped: the caller opens it again
    } finally {
      clearTimeout(silence);
    }
  }

  watch(canConnect, connect);
  connect();

  onScopeDispose(() => {
    isDisposed = true;
    clearTimeout(retryTimer);
    current?.abort();
  });

  return { data: readonly(data), status: readonly(status) };
}

/** The message ID of a refusal (envelope), or null for anything else, e.g. a proxy's page. */
async function messageIdOf(response: Response): Promise<string | null> {
  try {
    const body: unknown = await response.json();
    const message = (body as { message?: unknown } | null)?.message;
    return typeof message === "string" ? message : null;
  } catch {
    return null;
  }
}
