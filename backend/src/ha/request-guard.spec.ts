import { isDemoAddon, isSupervisorTokenSet, requestGuard } from "./request-guard";

const NONE = {
  isAddon: false,
  isDemo: false,
  isIngressOnly: false,
  hasSupervisorToken: false,
  hasLogin: false,
};

describe("requestGuard", () => {
  it("lets only ingress in for the app inside HA", () => {
    expect(
      requestGuard({
        isAddon: true,
        isDemo: false,
        isIngressOnly: false,
        hasSupervisorToken: false,
        hasLogin: false,
      }),
    ).toBe("ingress");
  });

  it("lets only ingress in for the demo app, which sets HOMEACE_INGRESS_ONLY", () => {
    expect(
      requestGuard({
        isAddon: false,
        isDemo: true,
        isIngressOnly: true,
        hasSupervisorToken: false,
        hasLogin: false,
      }),
    ).toBe("ingress");
  });

  it("keeps ingress when the flag is set against a real HA too", () => {
    expect(
      requestGuard({
        isAddon: false,
        isDemo: false,
        isIngressOnly: true,
        hasSupervisorToken: false,
        hasLogin: false,
      }),
    ).toBe("ingress");
  });

  it("stays open for the demo outside HA", () => {
    expect(
      requestGuard({
        isAddon: false,
        isDemo: true,
        isIngressOnly: false,
        hasSupervisorToken: false,
        hasLogin: false,
      }),
    ).toBe("open");
  });

  it("lets only this computer in during development against a real HA", () => {
    expect(
      requestGuard({
        isAddon: false,
        isDemo: false,
        isIngressOnly: false,
        hasSupervisorToken: false,
        hasLogin: false,
      }),
    ).toBe("local");
  });

  it("closes the demo inside HA by the Supervisor's token alone, should its flag be lost", () => {
    expect(requestGuard({ ...NONE, isDemo: true, hasSupervisorToken: true })).toBe("ingress");
  });

  it("only ever closes by the token: with it, everything is ingress", () => {
    for (const isAddon of [false, true]) {
      for (const isDemo of [false, true]) {
        for (const isIngressOnly of [false, true]) {
          for (const hasLogin of [false, true]) {
            const options = { isAddon, isDemo, isIngressOnly, hasSupervisorToken: true, hasLogin };
            expect(requestGuard(options)).toBe("ingress");
          }
        }
      }
    }
  });
});

describe("requestGuard with a login (HOMEACE_URL)", () => {
  it("asks for a login in HomeAce's own container", () => {
    expect(requestGuard({ ...NONE, hasLogin: true })).toBe("login");
  });

  it("keeps the app inside HA on ingress, HOMEACE_URL or not", () => {
    expect(requestGuard({ ...NONE, isAddon: true, hasLogin: true })).toBe("ingress");
    expect(requestGuard({ ...NONE, isIngressOnly: true, hasLogin: true })).toBe("ingress");
  });

  it("keeps the demo outside HA open: its home is invented", () => {
    expect(requestGuard({ ...NONE, isDemo: true, hasLogin: true })).toBe("open");
  });
});

describe("isDemoAddon", () => {
  it("is the demo inside HA, by its flag or the Supervisor's token", () => {
    expect(isDemoAddon({ isDemo: true, isIngressOnly: true, hasSupervisorToken: false })).toBe(
      true,
    );
    expect(isDemoAddon({ isDemo: true, isIngressOnly: false, hasSupervisorToken: true })).toBe(
      true,
    );
  });

  it("is never the local demo or the real app", () => {
    expect(isDemoAddon({ isDemo: true, isIngressOnly: false, hasSupervisorToken: false })).toBe(
      false,
    );
    expect(isDemoAddon({ isDemo: false, isIngressOnly: true, hasSupervisorToken: true })).toBe(
      false,
    );
  });
});

describe("isSupervisorTokenSet", () => {
  it("counts a blank token as none", () => {
    expect(isSupervisorTokenSet(undefined)).toBe(false);
    expect(isSupervisorTokenSet("  ")).toBe(false);
    expect(isSupervisorTokenSet("abc")).toBe(true);
  });
});
