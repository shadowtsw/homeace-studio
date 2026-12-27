import { isOwnLoginStart } from "./own-login-start";

describe("isOwnLoginStart (Session 260 F3)", () => {
  it("takes HomeAce's own button, the 'Neu anmelden' window and the address bar", () => {
    expect(isOwnLoginStart("same-origin")).toBe(true);
    expect(isOwnLoginStart("none")).toBe(true);
  });

  it("takes a start without the header (old browser, script): the limits hold for those", () => {
    expect(isOwnLoginStart(undefined)).toBe(true);
  });

  it("refuses another site's image, frame or link, and another port of the same host", () => {
    expect(isOwnLoginStart("cross-site")).toBe(false);
    expect(isOwnLoginStart("same-site")).toBe(false);
  });
});
