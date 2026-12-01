import type { Logger } from "@nestjs/common";
import type { Request, Response } from "express";

import { createIngressOnly, isIngressAddress } from "./ingress-only";

describe("isIngressAddress", () => {
  it.each(["172.30.32.2", "::ffff:172.30.32.2", "::FFFF:172.30.32.2"])("accepts %s", (address) => {
    expect(isIngressAddress(address)).toBe(true);
  });

  it.each([
    "172.30.33.77",
    "::ffff:172.30.33.77",
    "172.30.32.20",
    "172.30.32.1",
    "127.0.0.1",
    "::1",
    "",
    undefined,
  ])("refuses %s", (address) => {
    expect(isIngressAddress(address)).toBe(false);
  });
});

describe("createIngressOnly", () => {
  function setUp() {
    const warn = jest.fn();
    const ingressOnly = createIngressOnly({ warn } as unknown as Logger);

    const send = (remoteAddress: string | undefined, headers: Record<string, string> = {}) => {
      const next = jest.fn();
      const sendStatus = jest.fn();
      ingressOnly(
        { socket: { remoteAddress }, headers } as unknown as Request,
        { sendStatus } as unknown as Response,
        next,
      );

      return { next, sendStatus };
    };

    return { send, warn };
  }

  it("lets ingress through", () => {
    const { send, warn } = setUp();
    const { next, sendStatus } = send("::ffff:172.30.32.2");

    expect(next).toHaveBeenCalledTimes(1);
    expect(sendStatus).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it("refuses another app with 403, whatever its headers say", () => {
    const { send } = setUp();
    const { next, sendStatus } = send("::ffff:172.30.33.77", {
      "x-forwarded-for": "172.30.32.2",
      "x-real-ip": "172.30.32.2",
      "x-remote-user-id": "someone-else",
    });

    expect(next).not.toHaveBeenCalled();
    expect(sendStatus).toHaveBeenCalledWith(403);
  });

  it("refuses a connection without an address", () => {
    const { send } = setUp();

    expect(send(undefined).sendStatus).toHaveBeenCalledWith(403);
  });

  it("names each refused address once in the log", () => {
    const { send, warn } = setUp();
    send("::ffff:172.30.33.77");
    send("::ffff:172.30.33.77");
    send("::ffff:172.30.33.78");

    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("172.30.33.77"));
  });

  it("stops naming addresses after 20, and still refuses them", () => {
    const { send, warn } = setUp();
    for (let last = 1; last <= 20; last++) send(`172.30.33.${last}`);
    const { sendStatus } = send("172.30.33.99");

    expect(warn).toHaveBeenCalledTimes(20);
    expect(sendStatus).toHaveBeenCalledWith(403);
  });
});
