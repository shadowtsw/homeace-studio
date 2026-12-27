import { isOwnLoginStart } from "./own-login-start";

describe("isOwnLoginStart (Session 260 F3)", () => {
  it("takes HomeAce's own button, the address bar and the 'Neu anmelden' window", () => {
    expect(isOwnLoginStart({ fetchSite: "same-origin", fetchMode: "navigate" })).toBe(true);
    expect(isOwnLoginStart({ fetchSite: "none", fetchMode: "navigate" })).toBe(true);
  });

  it("takes a start without the headers (old browser, script): the limits hold for those", () => {
    expect(isOwnLoginStart({ fetchSite: undefined, fetchMode: undefined })).toBe(true);
  });

  it("refuses another page's image, frame or link", () => {
    expect(isOwnLoginStart({ fetchSite: "cross-site", fetchMode: "no-cors" })).toBe(false);
    expect(isOwnLoginStart({ fetchSite: "cross-site", fetchMode: "navigate" })).toBe(false);
    expect(isOwnLoginStart({ fetchSite: "same-site", fetchMode: "navigate" })).toBe(false);
  });

  it("refuses a start HomeAce's own page did not open as a page", () => {
    expect(isOwnLoginStart({ fetchSite: "same-origin", fetchMode: "cors" })).toBe(false);
    expect(isOwnLoginStart({ fetchSite: undefined, fetchMode: "no-cors" })).toBe(false);
  });
});
