import { isOwnLoginStart } from "./own-login-start";

const OWN = "http://192.168.1.20:8099/";

describe("isOwnLoginStart (Session 263 G2)", () => {
  it("takes a start of HomeAce's own page, also over http under a LAN IP", () => {
    expect(isOwnLoginStart({ origin: "http://192.168.1.20:8099", ownUrl: OWN })).toBe(true);
    expect(
      isOwnLoginStart({ origin: "https://home.example", ownUrl: "https://home.example/homeace/" }),
    ).toBe(true);
  });

  it("refuses another site, another port of the same host and another scheme", () => {
    expect(isOwnLoginStart({ origin: "http://evil.example", ownUrl: OWN })).toBe(false);
    expect(isOwnLoginStart({ origin: "http://192.168.1.20:8080", ownUrl: OWN })).toBe(false);
    expect(isOwnLoginStart({ origin: "https://192.168.1.20:8099", ownUrl: OWN })).toBe(false);
  });

  it("refuses a start without Origin (no browser page) and the opaque 'null'", () => {
    expect(isOwnLoginStart({ origin: undefined, ownUrl: OWN })).toBe(false);
    expect(isOwnLoginStart({ origin: "null", ownUrl: OWN })).toBe(false);
    expect(isOwnLoginStart({ origin: "", ownUrl: OWN })).toBe(false);
  });
});
