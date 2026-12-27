// @vitest-environment jsdom
import { expect, it, vi } from "vitest";

it("takes the one-time code of a login off the address before it reads its routes", async () => {
  const code = "c".repeat(43);
  window.history.replaceState(null, "", `/#login-code=${code}`);
  vi.resetModules();

  const { default: router } = await import("@/router");
  const { takeLoginCode } = await import("@/utils/auth/loginCode");

  expect(window.location.href).not.toContain(code);
  expect(router.options.history.location).toBe("/");
  expect(takeLoginCode()).toBe(code);
});
