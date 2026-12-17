import { ForbiddenException, Logger } from "@nestjs/common";

import { DEMO_ENDPOINT } from "../demo/demo.constants";
import { MemoryOverlayRepository } from "../demo/memory-overlay.repository";
import { createMcpToken, hasMcpTokenForm, McpAccessService } from "./mcp-access.service";

function createService({ isDemoAddon }: { isDemoAddon: boolean }) {
  const overlay = new MemoryOverlayRepository({});
  const access = new McpAccessService(overlay, { ...DEMO_ENDPOINT }, 8098, isDemoAddon);

  return { access, overlay };
}

describe("McpAccessService", () => {
  it("can be switched on in the local demo", async () => {
    const { access } = createService({ isDemoAddon: false });

    const overview = await access.setEnabled(true);

    expect(overview).toMatchObject({ isEnabled: true, isAvailable: true, isTokenForeign: false });
    expect(overview.token).not.toBeNull();
  });

  it("stays off in the demo app: switching on and a new token are refused", async () => {
    const { access, overlay } = createService({ isDemoAddon: true });

    await expect(access.setEnabled(true)).rejects.toThrow(ForbiddenException);
    await expect(access.renewToken()).rejects.toThrow(ForbiddenException);
    expect((await overlay.read()).mcp).toEqual({ isEnabled: false, token: null });
    expect(await access.overview()).toMatchObject({
      isEnabled: false,
      token: null,
      isAvailable: false,
    });
  });

  it("lets no request in in the demo app, even with a token kept from before", async () => {
    const { access, overlay } = createService({ isDemoAddon: true });
    await overlay.update((current) => ({ ...current, mcp: { isEnabled: true, token: "hac_x" } }));

    expect(await access.authorize("Bearer hac_x")).toBe("off");
  });
});

describe("McpAccessService: only a token HomeAce made opens the access (BE-12 floor)", () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
  });

  afterEach(() => {
    warn.mockRestore();
  });

  /** The access switched on with a token typed into the data file by hand. */
  async function withKeptToken(token: string) {
    const made = createService({ isDemoAddon: false });
    await made.overlay.update((current) => ({ ...current, mcp: { isEnabled: true, token } }));
    return made;
  }

  it("knows the form it makes, and nothing else", () => {
    expect(hasMcpTokenForm(createMcpToken())).toBe(true);
    for (const token of ["geheim", "hac_x", `hac_${"a".repeat(31)}`, `hac_${"a".repeat(33)}`]) {
      expect(hasMcpTokenForm(token)).toBe(false);
    }
    // O is not in the alphabet (nor 0, 1, l, I), and the prefix is lowercase
    expect(hasMcpTokenForm(`hac_${"O".repeat(32)}`)).toBe(false);
    expect(hasMcpTokenForm(`HAC_${"a".repeat(32)}`)).toBe(false);
  });

  it("refuses a foreign token like a wrong one, the right header included", async () => {
    const { access } = await withKeptToken("geheim");

    expect(await access.authorize("Bearer geheim")).toBe("denied");
    expect(await access.authorize("Bearer other")).toBe("denied");
    expect(await access.authorize(undefined)).toBe("denied");
  });

  it("says so once in the log with the way out, never with the token", async () => {
    const { access } = await withKeptToken("geheim");

    await access.authorize("Bearer geheim");
    await access.authorize("Bearer geheim");

    const lines = (warn.mock.calls as unknown[][]).map((call) => String(call[0]));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("Settings → AI access → Create new");
    expect(lines[0]).not.toContain("geheim");
  });

  it("shows it in the dialog and keeps the switch as it was", async () => {
    const { access } = await withKeptToken("geheim");

    expect(await access.overview()).toMatchObject({ isEnabled: true, isTokenForeign: true });
  });

  it("opens again with a new token, and logs again if a foreign one comes back", async () => {
    const { access, overlay } = await withKeptToken("geheim");
    await access.authorize("Bearer geheim");

    const { token, isTokenForeign, isEnabled } = await access.renewToken();

    expect({ isTokenForeign, isEnabled }).toEqual({ isTokenForeign: false, isEnabled: true });
    expect(await access.authorize(`Bearer ${token}`)).toBe("ok");

    await overlay.update((current) => ({ ...current, mcp: { isEnabled: true, token: "x" } }));
    await access.authorize("Bearer x");
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("still lets the right token in and refuses a wrong one", async () => {
    const { access } = createService({ isDemoAddon: false });
    const { token } = await access.setEnabled(true);

    expect(await access.authorize(`Bearer ${token}`)).toBe("ok");
    expect(await access.authorize(`Bearer ${createMcpToken()}`)).toBe("denied");
    expect(await access.authorize(token ?? "")).toBe("denied");
    expect(warn).not.toHaveBeenCalled();
  });
});
