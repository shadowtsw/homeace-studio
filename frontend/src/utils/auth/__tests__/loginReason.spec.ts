import { describe, expect, it } from "vitest";

import { loggedOutCode, LOGIN_REASON_TONE, readLoginReason, REFUSED_CODE } from "../loginReason";

describe("readLoginReason", () => {
  it("reads the backend's problem codes and the page's own", () => {
    expect(readLoginReason(REFUSED_CODE)).toBe("refused");
    expect(readLoginReason("not-admin")).toBe("notAdmin");
    expect(readLoginReason("failed")).toBe("failed");
    expect(readLoginReason("busy")).toBe("busy");
    // The backend's "expired" is the login start that took too long, not the session
    expect(readLoginReason("expired")).toBe("stale");
    expect(readLoginReason(loggedOutCode(true))).toBe("loggedOut");
    expect(readLoginReason(loggedOutCode(false))).toBe("loggedOutScene");
  });

  it("shows nothing for anything else on the address", () => {
    expect(readLoginReason(null)).toBeNull();
    expect(readLoginReason("")).toBeNull();
    expect(readLoginReason("toString")).toBeNull();
    expect(readLoginReason("<script>")).toBeNull();
  });

  it("warns only for problems, the rest is neutral", () => {
    expect(LOGIN_REASON_TONE).toEqual({
      notAdmin: "warn",
      failed: "warn",
      busy: "warn",
      refused: "warn",
      stale: "info",
      expired: "info",
      notKept: "info",
      loggedOut: "info",
      loggedOutScene: "warn",
    });
  });
});
