import type { Logger } from "@nestjs/common";
import type { Request, Response } from "express";

import { createOwnAddressGuard, OWN_ADDRESS_REFUSAL, ownAddressRefusal } from "./own-address-guard";

const OWN = "http://nas:8099/";

describe("ownAddressRefusal", () => {
  const check = (over: Partial<Parameters<typeof ownAddressRefusal>[0]>) =>
    ownAddressRefusal({
      ownUrl: OWN,
      host: "nas:8099",
      method: "GET",
      origin: undefined,
      fetchSite: undefined,
      ...over,
    });

  it("lets HomeAce's own address through", () => {
    expect(check({})).toBeNull();
    expect(check({ host: "NAS:8099" })).toBeNull();
  });

  it.each([
    ["another name (DNS rebinding)", "evil.example:8099"],
    ["the right name on another port", "nas:3000"],
    ["the IP instead of the name", "192.168.1.20:8099"],
    ["no Host at all", undefined],
    ["a user before the name", "evil@nas:8099"],
    ["a path after the name", "nas:8099/x"],
    ["a space", "nas :8099"],
  ])("refuses %s", (_name, host) => {
    expect(check({ host })).toBe("host");
  });

  it("answers under a name with an underscore, as Docker networks have them", () => {
    const own = "http://home_ace:8099/";

    expect(check({ ownUrl: own, host: "home_ace:8099" })).toBeNull();
    expect(check({ ownUrl: own, host: "home-ace:8099" })).toBe("host");
  });

  it("knows the default port: https://home.example/ is asked as home.example", () => {
    const own = "https://home.example/homeace/";

    expect(check({ ownUrl: own, host: "home.example" })).toBeNull();
    expect(check({ ownUrl: own, host: "home.example:443" })).toBeNull();
    expect(check({ ownUrl: own, host: "homeace:8099" })).toBe("host");
  });

  it("lets every change of its own page through", () => {
    expect(check({ method: "POST", origin: "http://nas:8099" })).toBeNull();
    expect(
      check({ method: "PUT", origin: "http://nas:8099", fetchSite: "same-origin" }),
    ).toBeNull();
  });

  it.each([
    ["another site", "https://evil.example"],
    ["another port on the same host", "http://nas:3000"],
    ["https instead of http", "https://nas:8099"],
    ["a sandboxed page", "null"],
  ])("refuses a change from %s", (_name, origin) => {
    expect(check({ method: "POST", origin })).toBe("origin");
    expect(check({ method: "DELETE", origin })).toBe("origin");
  });

  it("reads are never refused for their origin (the session guards them)", () => {
    expect(check({ method: "GET", origin: "https://evil.example" })).toBeNull();
  });

  it("without Origin lets a script (no Sec-Fetch-Site) and the same site through, not another site", () => {
    expect(check({ method: "POST" })).toBeNull();
    expect(check({ method: "POST", fetchSite: "same-origin" })).toBeNull();
    expect(check({ method: "POST", fetchSite: "cross-site" })).toBe("origin");
    expect(check({ method: "POST", fetchSite: "same-site" })).toBe("origin");
  });
});

describe("createOwnAddressGuard", () => {
  function setUp() {
    const warn = jest.fn<void, [string]>();
    const guard = createOwnAddressGuard(OWN, { warn } as unknown as Logger);

    const run = (method: string, headers: Record<string, string>) => {
      const next = jest.fn();
      const send = jest.fn();
      const response = { status: jest.fn(), type: jest.fn(), send };
      response.status.mockReturnValue(response);
      response.type.mockReturnValue(response);
      guard({ method, headers } as unknown as Request, response as unknown as Response, next);

      return { next, response };
    };

    return { run, warn };
  }

  it("passes its own address on without a word", () => {
    const { run, warn } = setUp();
    const { next, response } = run("GET", { host: "nas:8099" });

    expect(next).toHaveBeenCalledTimes(1);
    expect(response.status).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it("refuses another host with 403, a plain text and one log line naming both names", () => {
    const { run, warn } = setUp();
    const { next, response } = run("GET", { host: "evil.example:8099" });
    run("GET", { host: "evil.example:8099" });

    expect(next).not.toHaveBeenCalled();
    expect(response.status).toHaveBeenCalledWith(403);
    expect(response.send).toHaveBeenCalledWith(OWN_ADDRESS_REFUSAL.host);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('"evil.example:8099"');
    expect(String(warn.mock.calls[0][0])).toContain('"nas:8099" (HOMEACE_URL)');
    expect(String(warn.mock.calls[0][0])).toContain("pass the Host header on");
  });

  it("refuses a change from another page with 403 and one log line", () => {
    const { run, warn } = setUp();
    const { next, response } = run("POST", { host: "nas:8099", origin: "https://evil.example" });

    expect(next).not.toHaveBeenCalled();
    expect(response.send).toHaveBeenCalledWith(OWN_ADDRESS_REFUSAL.origin);
    expect(String(warn.mock.calls[0][0])).toContain('Refused a change from "https://evil.example"');
  });

  it("keeps a value from outside harmless in the log: quoted, cut, at most 20 lines", () => {
    const { run, warn } = setUp();
    run("POST", { host: "nas:8099", origin: `https://x.example/\n${"a".repeat(300)}` });
    for (let index = 0; index < 30; index++) run("GET", { host: `evil${index}.example` });

    const first = String(warn.mock.calls[0][0]);
    expect(first).not.toContain("\n");
    expect(first).toContain("\\n");
    expect(first.length).toBeLessThan(300);
    expect(warn).toHaveBeenCalledTimes(20);
  });

  it("masks a line separator in a header like every foreign text in the log (logText)", () => {
    const { run, warn } = setUp();
    const separator = String.fromCharCode(0x2028);
    run("POST", { host: "nas:8099", origin: `https://x.example/${separator}forged` });

    const first = String(warn.mock.calls[0][0]);
    expect(first).not.toContain(separator);
    expect(first).toContain("u2028");
  });
});
