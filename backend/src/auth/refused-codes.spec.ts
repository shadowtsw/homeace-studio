import { AUTH_LIMITS, AUTH_TIMING } from "./auth.constants";
import { RefusedCodes } from "./refused-codes";

const START = 1_000_000_000;
const EVERY = AUTH_TIMING.refusedCodeMs;

function spent(now = START): RefusedCodes {
  const refused = new RefusedCodes();
  for (let count = 0; count < AUTH_LIMITS.refusedCodes; count += 1) {
    expect(refused.isSpent(now)).toBe(false);
    refused.note(now);
  }
  return refused;
}

describe("RefusedCodes", () => {
  it("is spent after a few, and has one more after the wait", () => {
    const refused = spent();

    expect(refused.isSpent(START)).toBe(true);
    expect(refused.isSpent(START + EVERY - 1)).toBe(true);
    expect(refused.isSpent(START + EVERY)).toBe(false);

    refused.note(START + EVERY);
    expect(refused.isSpent(START + EVERY)).toBe(true);
  });

  it("forgets all of them in time", () => {
    const refused = spent();
    const later = START + AUTH_LIMITS.refusedCodes * EVERY;

    refused.note(later);
    refused.note(later);

    expect(refused.isSpent(later)).toBe(false);
  });

  it("never waits longer when the clock is set back", () => {
    const refused = spent();
    const earlier = START - 100 * EVERY;

    expect(refused.isSpent(earlier)).toBe(true);
    expect(refused.isSpent(earlier + EVERY)).toBe(false);
  });
});
