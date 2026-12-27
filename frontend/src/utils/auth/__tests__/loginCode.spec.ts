// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";

import { keepLoginCode, takeLoginCode } from "../loginCode";

const CODE = "c".repeat(43);

const openAt = (address: string): void => window.history.replaceState(null, "", address);

describe("the one-time code on the address", () => {
  beforeEach(() => {
    openAt("/");
    takeLoginCode();
  });

  it("is off the address at once and handed out once", () => {
    openAt(`/?x=1#login-code=${CODE}`);

    keepLoginCode();

    expect(window.location.href).toBe("http://localhost:3000/?x=1");
    expect(takeLoginCode()).toBe(CODE);
    expect(takeLoginCode()).toBeNull();
  });

  it("leaves the app's own routes alone", () => {
    openAt("/#/");

    expect(takeLoginCode()).toBeNull();
    expect(window.location.hash).toBe("#/");
  });

  it.each(["", "short", `${CODE}&x=1`, `${CODE}%0D%0A`, "c".repeat(129)])(
    "takes anything else off as well and forgets it: %j",
    (value) => {
      openAt(`/#login-code=${value}`);

      expect(takeLoginCode()).toBeNull();
      expect(window.location.hash).toBe("");
    },
  );
});
