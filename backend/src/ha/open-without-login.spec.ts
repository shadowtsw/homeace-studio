import {
  checkOpenWithoutLogin,
  NO_LOGIN_UNSAFE_ENV,
  OPEN_WITHOUT_LOGIN_TEXT,
  openWithoutLogin,
} from "./open-without-login";

describe("checkOpenWithoutLogin", () => {
  it("refuses to start the image without a login: it listens on every address", () => {
    expect(() =>
      checkOpenWithoutLogin({ guard: "local", listenHost: "0.0.0.0", isNoLoginConfirmed: false }),
    ).toThrow(OPEN_WITHOUT_LOGIN_TEXT.refused);
  });

  it("names the login as the way out, never the switch for tests (owner 29.12.2026)", () => {
    expect(OPEN_WITHOUT_LOGIN_TEXT.refused).toContain("HOMEACE_URL");
    expect(OPEN_WITHOUT_LOGIN_TEXT.refused).toContain("HA_URL");
    expect(OPEN_WITHOUT_LOGIN_TEXT.refused).not.toContain(NO_LOGIN_UNSAFE_ENV);
  });

  it("starts when the person confirms that only this computer reaches it, with a line in the log", () => {
    expect(
      checkOpenWithoutLogin({ guard: "local", listenHost: "0.0.0.0", isNoLoginConfirmed: true }),
    ).toBe("confirmed");
  });

  it.each(["127.0.0.1", "::1", "localhost"])(
    "starts without a word when it listens on %s only (local development)",
    (listenHost) => {
      expect(
        checkOpenWithoutLogin({ guard: "local", listenHost, isNoLoginConfirmed: false }),
      ).toBeNull();
    },
  );

  it.each(["ingress", "login", "open"] as const)(
    "has nothing to say with the %s guard (app in HA, login, demo)",
    (guard) => {
      expect(
        checkOpenWithoutLogin({ guard, listenHost: null, isNoLoginConfirmed: false }),
      ).toBeNull();
    },
  );

  it("counts every address (null) as open", () => {
    expect(() =>
      checkOpenWithoutLogin({ guard: "local", listenHost: null, isNoLoginConfirmed: false }),
    ).toThrow(OPEN_WITHOUT_LOGIN_TEXT.refused);
  });
});

describe("openWithoutLogin", () => {
  it("is named for what it costs; the old test name is not taken (owner 26.12.2026)", () => {
    expect(NO_LOGIN_UNSAFE_ENV).toBe("HOMEACE_NO_LOGIN_UNSAFE");
    expect(OPEN_WITHOUT_LOGIN_TEXT.confirmed).toContain("HOMEACE_NO_LOGIN_UNSAFE is on");
    expect(JSON.stringify(OPEN_WITHOUT_LOGIN_TEXT)).not.toContain("LOCAL_ONLY");
  });

  it("answers without throwing, for the UI's strip", () => {
    const open = { guard: "local", listenHost: null } as const;

    expect(openWithoutLogin({ ...open, isNoLoginConfirmed: false })).toBe("refused");
    expect(openWithoutLogin({ ...open, isNoLoginConfirmed: true })).toBe("confirmed");
    expect(
      openWithoutLogin({ guard: "login", listenHost: null, isNoLoginConfirmed: true }),
    ).toBeNull();
    expect(
      openWithoutLogin({ guard: "local", listenHost: "127.0.0.1", isNoLoginConfirmed: true }),
    ).toBeNull();
  });
});
