import { listenHost } from "./listen-host";

describe("listenHost", () => {
  it("listens everywhere as an app and in the demo, whatever HOST says", () => {
    expect(listenHost({ isAddon: true, isDemo: false, host: "127.0.0.1" })).toBeNull();
    expect(listenHost({ isAddon: false, isDemo: true, host: undefined })).toBeNull();
  });

  it("listens on this computer only against a real HA", () => {
    expect(listenHost({ isAddon: false, isDemo: false, host: undefined })).toBe("127.0.0.1");
    expect(listenHost({ isAddon: false, isDemo: false, host: " " })).toBe("127.0.0.1");
  });

  it("takes HOST against a real HA, as the image sets it", () => {
    expect(listenHost({ isAddon: false, isDemo: false, host: "0.0.0.0" })).toBe("0.0.0.0");
  });
});
