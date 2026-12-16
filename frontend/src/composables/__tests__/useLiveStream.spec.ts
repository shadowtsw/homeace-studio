import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, ref } from "vue";

import { watchAuth } from "@/services/authWatch";
import { checkSession, forgetSessionKey } from "@/services/session";

import { LIVE_RETRY_MS, LIVE_SILENCE_MS, useLiveStream } from "../useLiveStream";

const KEY = "k".repeat(43);
const encoder = new TextEncoder();

/** A stream the test writes into, like the backend's event stream. */
function openStream(): { response: Response; send: (text: string) => void; end: () => void } {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => (controller = c) });
  return {
    response: new Response(body, { status: 200 }),
    send: (text) => controller.enqueue(encoder.encode(text)),
    end: () => controller.close(),
  };
}

const refusal = (status: number, message: string) =>
  new Response(JSON.stringify({ message, error: true, data: null }), { status });

function start(canConnect = ref(true)) {
  const scope = effectScope();
  const stream = scope.run(() => useLiveStream({ url: "api/events", canConnect }))!;
  return { ...stream, canConnect, stop: () => scope.stop() };
}

describe("useLiveStream (live updates in the container)", () => {
  const onLoggedOut = vi.fn<() => void>();
  const onWaiting = vi.fn<() => void>();
  const onAnswer = vi.fn<() => void>();

  beforeEach(async () => {
    vi.useFakeTimers();
    watchAuth({ onLoggedOut, onWaiting, onAnswer });
    vi.stubGlobal(
      "fetch",
      vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ data: { userId: "u1", userName: "", key: KEY } })),
        ),
    );
    await checkSession();
  });

  afterEach(() => {
    forgetSessionKey();
    watchAuth(null);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("sends the session key and passes on the default events", async () => {
    const live = openStream();
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(live.response);
    vi.stubGlobal("fetch", fetch);
    const { data, status, stop } = start();

    await vi.advanceTimersByTimeAsync(0);
    expect(status.value).toBe("OPEN");
    expect(onAnswer).toHaveBeenCalled();
    const init = fetch.mock.calls[0]?.[1] as RequestInit;
    expect((init.headers as Record<string, string>)["x-homeace-session"]).toBe(KEY);

    live.send('event: ping\ndata: {}\n\ndata: {"type":"changed","seq":1}\n\n');
    await vi.advanceTimersByTimeAsync(0);
    expect(data.value).toBe('{"type":"changed","seq":1}');
    stop();
  });

  it("says the login ended and stops trying while logged out", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(refusal(401, "AUTH_REQUIRED"));
    vi.stubGlobal("fetch", fetch);
    const canConnect = ref(true);
    onLoggedOut.mockImplementation(() => (canConnect.value = false));
    const { status, stop } = start(canConnect);

    await vi.advanceTimersByTimeAsync(LIVE_RETRY_MS * 3);

    expect(onLoggedOut).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(status.value).toBe("CLOSED");

    // After a new login it connects again
    fetch.mockResolvedValue(openStream().response);
    canConnect.value = true;
    await nextTick();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(status.value).toBe("OPEN");
    stop();
  });

  it("keeps trying every few seconds while HA cannot confirm the login", async () => {
    const live = openStream();
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(refusal(503, "AUTH_HA_UNREACHABLE"))
      .mockResolvedValueOnce(refusal(503, "AUTH_HA_UNREACHABLE"))
      .mockResolvedValueOnce(live.response);
    vi.stubGlobal("fetch", fetch);
    const { status, stop } = start();

    await vi.advanceTimersByTimeAsync(0);
    expect(onWaiting).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(LIVE_RETRY_MS);
    expect(onWaiting).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(LIVE_RETRY_MS);

    expect(status.value).toBe("OPEN");
    expect(onAnswer).toHaveBeenCalledTimes(1);
    stop();
  });

  it("opens the stream again when it ended or went silent", async () => {
    const first = openStream();
    const second = openStream();
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(first.response)
      .mockResolvedValueOnce(second.response)
      .mockResolvedValue(openStream().response);
    vi.stubGlobal("fetch", fetch);
    const { stop } = start();
    await vi.advanceTimersByTimeAsync(0);

    first.end();
    await vi.advanceTimersByTimeAsync(LIVE_RETRY_MS);
    expect(fetch).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(LIVE_SILENCE_MS + LIVE_RETRY_MS);
    expect(fetch).toHaveBeenCalledTimes(3);
    stop();
  });

  it("stops for good when its page part goes away", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(refusal(503, "AUTH_HA_UNREACHABLE"));
    vi.stubGlobal("fetch", fetch);
    const { stop } = start();
    await vi.advanceTimersByTimeAsync(0);

    stop();
    await vi.advanceTimersByTimeAsync(LIVE_RETRY_MS * 3);

    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
