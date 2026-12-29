// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { watchAdmin } from "@/services/adminWatch";
import { apiFetch } from "@/services/api";
import { ADMIN_RETRY_MS, useAdminStore } from "@/stores/adminStore";
import { useAuthStore } from "@/stores/authStore";

type Answer = { status: number; message: string } | "haPage" | "nothing";

const REFUSED: Answer = { status: 403, message: "ADMIN_ONLY" };
const WAITING: Answer = { status: 503, message: "ADMIN_CHECK_WAITING" };
/** What HomeAce answers inside HA to the session check: there is no login there. */
const NOT_HERE: Answer = { status: 404, message: "NOT_FOUND" };

/** Every request gets the current answer until the next one is set. */
let current: Answer = NOT_HERE;
const fetchCall = vi.fn<typeof globalThis.fetch>(async () => {
  if (current === "nothing") throw new TypeError("Failed to fetch");
  if (current === "haPage") return new Response("502: Bad Gateway", { status: 502 });
  const { status, message } = current;
  return new Response(JSON.stringify({ message, error: status >= 400, data: null }), { status });
});

/** The start of the page, like main.ts. */
async function open(answer: Answer) {
  current = answer;
  const admin = useAdminStore();
  admin.init();
  const auth = useAuthStore();
  await auth.init();
  return { admin, auth };
}

const request = () => apiFetch({ path: "/entries" }).catch(() => undefined);
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe("adminStore (HomeAce inside HA)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", fetchCall);
    fetchCall.mockClear();
    setActivePinia(createPinia());
  });
  afterEach(() => {
    watchAdmin(null);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("shows the studio to an administrator and asks nothing more", async () => {
    const { admin, auth } = await open(NOT_HERE);
    await pass(ADMIN_RETRY_MS * 3);

    expect(admin.page).toBeNull();
    expect(auth.mode).toBe("app");
    expect(fetchCall).toHaveBeenCalledTimes(1);
  });

  it("shows the page for everybody else, and does not ask again by itself", async () => {
    const { admin } = await open(REFUSED);
    await pass(ADMIN_RETRY_MS * 3);

    expect(admin.page).toBe("refused");
    expect(fetchCall).toHaveBeenCalledTimes(1);
  });

  it("waits for HA, asks again every few seconds and goes on by itself", async () => {
    const { admin } = await open(WAITING);
    expect(admin.page).toBe("waiting");

    await pass(ADMIN_RETRY_MS);
    await pass(ADMIN_RETRY_MS);
    expect(admin.page).toBe("waiting");
    expect(fetchCall).toHaveBeenCalledTimes(3);

    current = NOT_HERE;
    await pass(ADMIN_RETRY_MS);
    expect(admin.page).toBeNull();
    expect(admin.isWaiting).toBe(false);

    await pass(ADMIN_RETRY_MS * 3);
    expect(fetchCall).toHaveBeenCalledTimes(4);
  });

  it("goes from waiting to the other page when HA says it is no administrator", async () => {
    const { admin } = await open(WAITING);
    current = REFUSED;
    await pass(ADMIN_RETRY_MS);

    expect(admin.page).toBe("refused");
  });

  it.each(["haPage", "nothing"] as const)(
    "takes no answer of HomeAce for none while it waits: %s",
    async (answer) => {
      const { admin } = await open(WAITING);
      current = answer;
      await pass(ADMIN_RETRY_MS * 2);
      expect(admin.page).toBe("waiting");

      current = NOT_HERE;
      await pass(ADMIN_RETRY_MS);
      expect(admin.page).toBeNull();
    },
  );

  it("keeps the studio while working when HA does not answer, and says so until it does", async () => {
    const { admin } = await open(NOT_HERE);
    current = WAITING;
    await request();

    expect(admin.page).toBeNull();
    expect(admin.isWaiting).toBe(true);

    current = NOT_HERE;
    await pass(ADMIN_RETRY_MS);
    expect(admin.isWaiting).toBe(false);
  });

  it("shows the page while working when the right is gone, and stays there", async () => {
    const { admin } = await open(NOT_HERE);
    current = REFUSED;
    await request();
    expect(admin.page).toBe("refused");

    // An answer to a request from before arrives late
    current = { status: 200, message: "OK" };
    await request();
    current = WAITING;
    await request();

    expect(admin.page).toBe("refused");
    expect(admin.isWaiting).toBe(false);
  });

  it("asks one question at a time however often the live stream ends", async () => {
    const { admin } = await open(NOT_HERE);
    admin.askAgain();
    admin.askAgain();
    current = REFUSED;
    await pass(ADMIN_RETRY_MS);

    expect(fetchCall).toHaveBeenCalledTimes(2);
    expect(admin.page).toBe("refused");
  });
});
