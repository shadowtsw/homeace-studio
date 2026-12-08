import { ForbiddenException } from "@nestjs/common";

import { DEMO_ENDPOINT } from "../demo/demo.constants";
import { MemoryOverlayRepository } from "../demo/memory-overlay.repository";
import { McpAccessService } from "./mcp-access.service";

function createService({ isDemoAddon }: { isDemoAddon: boolean }) {
  const overlay = new MemoryOverlayRepository({});
  const access = new McpAccessService(overlay, { ...DEMO_ENDPOINT }, 8098, isDemoAddon);

  return { access, overlay };
}

describe("McpAccessService", () => {
  it("can be switched on in the local demo", async () => {
    const { access } = createService({ isDemoAddon: false });

    const overview = await access.setEnabled(true);

    expect(overview).toMatchObject({ isEnabled: true, isAvailable: true });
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
