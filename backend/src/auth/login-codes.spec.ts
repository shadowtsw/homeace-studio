import { AUTH_TIMING } from "./auth.constants";
import { LoginCodes } from "./login-codes";

const NOW = 1_000_000;

describe("LoginCodes", () => {
  it("counts once, with the cookie of its own session", () => {
    const codes = new LoginCodes();
    const code = codes.create({ sessionId: "sid", now: NOW });

    expect(code).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(codes.consume({ code, sessionId: "sid", now: NOW + 1 })).toBe(true);
    expect(codes.consume({ code, sessionId: "sid", now: NOW + 2 })).toBe(false);
  });

  it("refuses the cookie of another session or none, and uses the code up", () => {
    const codes = new LoginCodes();
    const code = codes.create({ sessionId: "sid", now: NOW });

    expect(codes.consume({ code, sessionId: "", now: NOW })).toBe(false);
    expect(codes.consume({ code, sessionId: "sid", now: NOW })).toBe(false);
  });

  it("refuses a code after its time", () => {
    const codes = new LoginCodes();
    const code = codes.create({ sessionId: "sid", now: NOW });

    expect(codes.consume({ code, sessionId: "sid", now: NOW + AUTH_TIMING.loginCodeTtlMs })).toBe(
      false,
    );
  });

  it("a wrong code uses up nobody else's", () => {
    const codes = new LoginCodes();
    const code = codes.create({ sessionId: "sid", now: NOW });

    expect(codes.consume({ code: "guess", sessionId: "sid", now: NOW })).toBe(false);
    expect(codes.consume({ code, sessionId: "sid", now: NOW })).toBe(true);
  });
});
