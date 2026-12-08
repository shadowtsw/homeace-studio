import { requestGuard } from "./request-guard";

describe("requestGuard", () => {
  it("lets only ingress in for the app inside HA", () => {
    expect(requestGuard({ isAddon: true, isDemo: false, isIngressOnly: false })).toBe("ingress");
  });

  it("lets only ingress in for the demo app, which sets HOMEACE_INGRESS_ONLY", () => {
    expect(requestGuard({ isAddon: false, isDemo: true, isIngressOnly: true })).toBe("ingress");
  });

  it("keeps ingress when the flag is set against a real HA too", () => {
    expect(requestGuard({ isAddon: false, isDemo: false, isIngressOnly: true })).toBe("ingress");
  });

  it("stays open for the demo outside HA", () => {
    expect(requestGuard({ isAddon: false, isDemo: true, isIngressOnly: false })).toBe("open");
  });

  it("lets only this computer in during development against a real HA", () => {
    expect(requestGuard({ isAddon: false, isDemo: false, isIngressOnly: false })).toBe("local");
  });
});
