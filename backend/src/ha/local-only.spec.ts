import type { Request, Response } from "express";

import { isLocalHost, isOwnPage, localOnly } from "./local-only";

describe("isLocalHost", () => {
  it.each([
    "localhost",
    "localhost:8099",
    "LOCALHOST:80",
    "127.0.0.1:8099",
    "192.168.1.5:8099",
    "[::1]:8099",
  ])("accepts %s", (host) => {
    expect(isLocalHost(host)).toBe(true);
  });

  it.each([
    "evil.example",
    "evil.example:8099",
    "localhost.evil.example",
    "127.0.0.1.evil.example",
    "evil.example/localhost",
    "",
    undefined,
  ])("refuses %s", (host) => {
    expect(isLocalHost(host)).toBe(false);
  });
});

describe("isOwnPage", () => {
  const host = "localhost:8099";

  it("accepts its own page and requests without a page", () => {
    expect(isOwnPage({ host, origin: "http://localhost:8099", fetchSite: "same-origin" })).toBe(
      true,
    );
    expect(isOwnPage({ host, origin: undefined, fetchSite: undefined })).toBe(true);
    expect(isOwnPage({ host, origin: undefined, fetchSite: "none" })).toBe(true);
    expect(
      isOwnPage({ host: "localhost:80", origin: "http://localhost", fetchSite: undefined }),
    ).toBe(true);
    expect(isOwnPage({ host: "10.0.0.5", origin: "https://10.0.0.5", fetchSite: undefined })).toBe(
      true,
    );
  });

  it.each(["http://evil.example", "http://localhost:3000", "http://127.0.0.1:8099", "null", ""])(
    "refuses the page %s",
    (origin) => {
      expect(isOwnPage({ host, origin, fetchSite: undefined })).toBe(false);
    },
  );

  it.each(["cross-site", "same-site"])("refuses %s without an origin", (fetchSite) => {
    expect(isOwnPage({ host, origin: undefined, fetchSite })).toBe(false);
  });
});

describe("localOnly", () => {
  function send(method: string, headers: Record<string, string>) {
    const next = jest.fn();
    const response = { status: jest.fn(), type: jest.fn(), send: jest.fn() };
    response.status.mockReturnValue(response);
    response.type.mockReturnValue(response);
    localOnly({ method, headers } as unknown as Request, response as unknown as Response, next);

    return { next, response };
  }

  it("lets its own page change things", () => {
    const { next } = send("POST", { host: "localhost:8099", origin: "http://localhost:8099" });

    expect(next).toHaveBeenCalledTimes(1);
  });

  it("refuses a change from another web page", () => {
    const { next, response } = send("POST", {
      host: "localhost:8099",
      origin: "http://evil.example",
    });

    expect(next).not.toHaveBeenCalled();
    expect(response.status).toHaveBeenCalledWith(403);
  });

  it("lets a link on another page open it", () => {
    const { next } = send("GET", { host: "localhost:8099", "sec-fetch-site": "cross-site" });

    expect(next).toHaveBeenCalledTimes(1);
  });

  it.each(["GET", "POST", "OPTIONS"])("refuses %s under a name", (method) => {
    const { next, response } = send(method, {
      host: "evil.example:8099",
      origin: "http://evil.example:8099",
      "sec-fetch-site": "same-origin",
    });

    expect(next).not.toHaveBeenCalled();
    expect(response.status).toHaveBeenCalledWith(403);
  });
});
