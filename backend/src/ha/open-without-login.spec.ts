import { checkOpenWithoutLogin, OPEN_WITHOUT_LOGIN_TEXT } from "./open-without-login";

describe("checkOpenWithoutLogin", () => {
  it("refuses to start the image without a login: it listens on every address", () => {
    expect(() =>
      checkOpenWithoutLogin({ guard: "local", listenHost: "0.0.0.0", isLocalOnlyConfirmed: false }),
    ).toThrow(OPEN_WITHOUT_LOGIN_TEXT.refused);
  });

  it("names both ways out in the refusal", () => {
    expect(OPEN_WITHOUT_LOGIN_TEXT.refused).toContain("HOMEACE_URL");
    expect(OPEN_WITHOUT_LOGIN_TEXT.refused).toContain("HOMEACE_LOCAL_ONLY=true");
    expect(OPEN_WITHOUT_LOGIN_TEXT.refused).toContain("127.0.0.1:8099:8099");
  });

  it("starts when the person confirms that only this computer reaches it, with a line in the log", () => {
    expect(
      checkOpenWithoutLogin({ guard: "local", listenHost: "0.0.0.0", isLocalOnlyConfirmed: true }),
    ).toBe("confirmed");
  });

  it.each(["127.0.0.1", "::1", "localhost"])(
    "starts without a word when it listens on %s only (local development)",
    (listenHost) => {
      expect(
        checkOpenWithoutLogin({ guard: "local", listenHost, isLocalOnlyConfirmed: false }),
      ).toBeNull();
    },
  );

  it.each(["ingress", "login", "open"] as const)(
    "has nothing to say with the %s guard (app in HA, login, demo)",
    (guard) => {
      expect(
        checkOpenWithoutLogin({ guard, listenHost: null, isLocalOnlyConfirmed: false }),
      ).toBeNull();
    },
  );

  it("counts every address (null) as open", () => {
    expect(() =>
      checkOpenWithoutLogin({ guard: "local", listenHost: null, isLocalOnlyConfirmed: false }),
    ).toThrow(OPEN_WITHOUT_LOGIN_TEXT.refused);
  });
});
