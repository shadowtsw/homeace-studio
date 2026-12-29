import { afterEach, describe, expect, it, vi } from "vitest";

import { restoreScene, restoreSceneOnLeave } from "@/services/scenesService";
import { forgetSessionKey, setSessionKey } from "@/services/sessionKey";

const KEY = "k".repeat(43);
const TRIAL = { entityId: "scene.evening", trialId: "k3x9-0a7bq2" };
const BODY = JSON.stringify({ trialId: TRIAL.trialId });

afterEach(() => {
  forgetSessionKey();
  vi.unstubAllGlobals();
});

describe("restoreScene", () => {
  it("asks with the login it is given instead of the page's own", async () => {
    setSessionKey(KEY);
    const otherKey = "o".repeat(43);
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(() =>
        Promise.resolve(new Response(JSON.stringify({ message: "OK", error: false, data: null }))),
      );
    vi.stubGlobal("fetch", fetch);

    await restoreScene({ ...TRIAL, key: otherKey });
    await restoreScene(TRIAL);

    const sentKeys = fetch.mock.calls.map(([, init]) =>
      new Headers(init?.headers).get("x-homeace-session"),
    );
    expect(sentKeys).toEqual([otherKey, KEY]);
    // No values go along: the backend only brings back what it kept itself
    // It outlives the page: closed right after leaving the scene, the devices still go back
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({ body: BODY, keepalive: true });
  });
});

describe("restoreSceneOnLeave", () => {
  it("uses a beacon inside HA, as before", () => {
    const sendBeacon = vi.fn<(url: string, data?: BodyInit | null) => boolean>(() => true);
    const fetch = vi.fn<typeof globalThis.fetch>();
    vi.stubGlobal("navigator", { sendBeacon });
    vi.stubGlobal("fetch", fetch);

    restoreSceneOnLeave(TRIAL);

    expect(sendBeacon).toHaveBeenCalledWith("api/scenes/scene.evening/restore", expect.any(Blob));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sends a keepalive request with the session key in the container (a beacon cannot)", () => {
    setSessionKey(KEY);
    const sendBeacon = vi.fn<(url: string, data?: BodyInit | null) => boolean>(() => true);
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("navigator", { sendBeacon });
    vi.stubGlobal("fetch", fetch);

    restoreSceneOnLeave(TRIAL);

    expect(sendBeacon).not.toHaveBeenCalled();
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("api/scenes/scene.evening/restore");
    expect(init).toMatchObject({ method: "POST", keepalive: true, body: BODY });
    expect((init.headers as Record<string, string>)["x-homeace-session"]).toBe(KEY);
  });
});
