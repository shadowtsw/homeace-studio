import { AUTH_LIMITS, AUTH_TIMING, LOGIN_PROBLEM } from "./auth.constants";
import { CodeExchange } from "./code-exchange";
import {
  HaLoginUnreachableError,
  type HaLoginRepository,
  type HaTokens,
} from "./repositories/login.repository";

const TOKENS: HaTokens = { accessToken: "a", refreshToken: "r" };

/** HA as it counts: a refused code adds one, a login that works clears them. */
function setUp() {
  const clock = { time: 1_000_000, now: () => clock.time };
  const warn = jest.fn<void, [string]>();
  const counted = { now: 0, most: 0 };
  const ha = {
    exchangeCode: jest.fn<Promise<HaTokens | null>, [string]>((code) => {
      if (code === "good") return Promise.resolve(TOKENS);
      counted.now += 1;
      counted.most = Math.max(counted.most, counted.now);
      return Promise.resolve(null);
    }),
    clearFailedLogins: jest.fn<Promise<void>, []>(() => {
      counted.now = 0;
      return Promise.resolve();
    }),
    refreshAccess: jest.fn(),
    currentUser: jest.fn(),
    revoke: jest.fn(),
  } satisfies HaLoginRepository;
  const exchange = new CodeExchange({ ha, clock, logger: { warn } });

  return { clock, warn, counted, ha, exchange };
}

describe("CodeExchange", () => {
  it("hands HA's tokens on", async () => {
    const { ha, exchange } = setUp();

    expect(await exchange.exchange("good")).toBe(TOKENS);
    expect(ha.clearFailedLogins).not.toHaveBeenCalled();
  });

  it("never lets HA count more than one, also for many at once", async () => {
    const { counted, ha, exchange } = setUp();

    const answers = await Promise.all(
      Array.from({ length: 30 }, (_, index) => exchange.exchange(`junk${index}`)),
    );

    expect(counted.most).toBe(1);
    expect(ha.exchangeCode).toHaveBeenCalledTimes(AUTH_LIMITS.refusedCodes);
    expect(answers.filter((answer) => answer === LOGIN_PROBLEM.busy)).toHaveLength(
      30 - AUTH_LIMITS.refusedCodes,
    );
  });

  it("clears before the next code when it could not right after the refusal", async () => {
    const { counted, ha, exchange } = setUp();
    ha.clearFailedLogins.mockRejectedValueOnce(new HaLoginUnreachableError("down"));

    expect(await exchange.exchange("junk")).toBe(LOGIN_PROBLEM.failed);
    expect(counted.now).toBe(1);

    await exchange.exchange("junk");
    expect(counted.most).toBe(1);
  });

  it("sends no further code while HA cannot be made to forget", async () => {
    const { ha, exchange } = setUp();
    ha.clearFailedLogins.mockRejectedValue(new HaLoginUnreachableError("down"));
    await exchange.exchange("junk");

    await expect(exchange.exchange("good")).rejects.toThrow(HaLoginUnreachableError);
    expect(ha.exchangeCode).toHaveBeenCalledTimes(1);
  });

  it("takes an answer that got lost for a possible refusal, but does not use up the few", async () => {
    const { ha, exchange } = setUp();
    ha.exchangeCode.mockRejectedValueOnce(new HaLoginUnreachableError("no answer"));

    await expect(exchange.exchange("good")).rejects.toThrow(HaLoginUnreachableError);
    expect(await exchange.exchange("good")).toBe(TOKENS);
    expect(ha.clearFailedLogins).toHaveBeenCalledTimes(1);
  });

  it("clears no more often than half of what an open page causes by its rechecks", async () => {
    const { clock, ha, exchange } = setUp();
    const hours = 24;
    for (let minute = 0; minute < hours * 60; minute += 1) {
      await exchange.exchange("junk");
      clock.time += 60_000;
    }

    const rechecks = (hours * 60 * 60_000) / AUTH_TIMING.recheckMs;
    expect(ha.clearFailedLogins.mock.calls.length).toBeLessThanOrEqual(
      rechecks / 2 + AUTH_LIMITS.refusedCodes,
    );
  });
});
