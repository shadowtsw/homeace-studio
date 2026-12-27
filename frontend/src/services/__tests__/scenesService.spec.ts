import { afterEach, describe, expect, it, vi } from "vitest";

import { restoreSceneOnLeave } from "@/services/scenesService";
import { forgetSessionKey, setSessionKey } from "@/services/sessionKey";

const KEY = "k".repeat(43);

afterEach(() => {
  forgetSessionKey();
  vi.unstubAllGlobals();
});

describe("restoreSceneOnLeave", () => {
  it("uses a beacon inside HA, as before", () => {
    const sendBeacon = vi.fn<(url: string, data?: BodyInit | null) => boolean>(() => true);
    const fetch = vi.fn<typeof globalThis.fetch>();
    vi.stubGlobal("navigator", { sendBeacon });
    vi.stubGlobal("fetch", fetch);

    restoreSceneOnLeave("scene.evening");

    expect(sendBeacon).toHaveBeenCalledWith("api/scenes/scene.evening/restore", expect.any(Blob));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sends a keepalive request with the session key in the container (a beacon cannot)", () => {
    setSessionKey(KEY);
    const sendBeacon = vi.fn<(url: string, data?: BodyInit | null) => boolean>(() => true);
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("navigator", { sendBeacon });
    vi.stubGlobal("fetch", fetch);

    restoreSceneOnLeave("scene.evening");

    expect(sendBeacon).not.toHaveBeenCalled();
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("api/scenes/scene.evening/restore");
    expect(init).toMatchObject({ method: "POST", keepalive: true, body: "{}" });
    expect((init.headers as Record<string, string>)["x-homeace-session"]).toBe(KEY);
  });
});
