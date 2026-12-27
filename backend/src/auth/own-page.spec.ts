import { isFromOwnPage } from "./own-page";

const OWN = "http://192.168.1.20:8099/";

describe("isFromOwnPage (Session 263 G2)", () => {
  it("takes a start of HomeAce's own page, also over http under a LAN IP", () => {
    expect(isFromOwnPage({ origin: "http://192.168.1.20:8099", ownUrl: OWN })).toBe(true);
    expect(
      isFromOwnPage({ origin: "https://home.example", ownUrl: "https://home.example/homeace/" }),
    ).toBe(true);
  });

  it("refuses another site, another port of the same host and another scheme", () => {
    expect(isFromOwnPage({ origin: "http://evil.example", ownUrl: OWN })).toBe(false);
    expect(isFromOwnPage({ origin: "http://192.168.1.20:8080", ownUrl: OWN })).toBe(false);
    expect(isFromOwnPage({ origin: "https://192.168.1.20:8099", ownUrl: OWN })).toBe(false);
  });

  it("refuses a start without Origin (no browser page) and the opaque 'null'", () => {
    expect(isFromOwnPage({ origin: undefined, ownUrl: OWN })).toBe(false);
    expect(isFromOwnPage({ origin: "null", ownUrl: OWN })).toBe(false);
    expect(isFromOwnPage({ origin: "", ownUrl: OWN })).toBe(false);
  });
});
