import type { Request, Response } from "express";

import { CONTAINER_CSP, securityHeaders } from "./security-headers";

describe("securityHeaders", () => {
  function run() {
    const headers: Record<string, string> = {};
    const response = { setHeader: (name: string, value: string) => (headers[name] = value) };
    const next = jest.fn();
    securityHeaders({} as Request, response as unknown as Response, next);

    return { headers, next };
  }

  it("sets the browser rules on every answer and passes it on", () => {
    const { headers, next } = run();

    expect(headers["Content-Security-Policy"]).toBe(CONTAINER_CSP);
    expect(headers["X-Frame-Options"]).toBe("DENY");
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["Referrer-Policy"]).toBe("same-origin");
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("allows scripts only from HomeAce itself and no frame around it", () => {
    const rules = new Map(
      CONTAINER_CSP.split("; ").map((rule) => {
        const [name, ...values] = rule.split(" ");
        return [name, values];
      }),
    );

    expect(rules.get("script-src")).toEqual(["'self'"]);
    expect(rules.get("worker-src")).toEqual(["'self'"]);
    expect(rules.get("object-src")).toEqual(["'none'"]);
    expect(rules.get("frame-ancestors")).toEqual(["'none'"]);
    expect(CONTAINER_CSP).not.toContain("unsafe-eval");
  });
});
