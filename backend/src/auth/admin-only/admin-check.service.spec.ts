import { Logger } from "@nestjs/common";

import { HaCommandError } from "../../ha/ha-command.error";
import type { HaConnectionService } from "../../ha/ha-connection.service";
import { HA_REQUEST_TIMEOUT_MS } from "../../ha/ha.constants";
import { HaTimeoutError } from "../../ha/ha-timeout.error";
import { HaUnreachableError } from "../../ha/ha-unreachable.error";
import { AdminCheckService } from "./admin-check.service";
import { ADMIN_TIMING } from "./admin-only.constants";

const OWNER = { id: "owner", is_owner: true, is_active: true, group_ids: [] };
const ADMIN = { id: "admin", is_owner: false, is_active: true, group_ids: ["system-admin"] };
const GUEST = { id: "guest", is_owner: false, is_active: true, group_ids: ["system-users"] };
const AWAY = new HaUnreachableError("Home Assistant is away");

function setUp(answer: () => Promise<unknown> = () => Promise.resolve([OWNER, ADMIN, GUEST])) {
  let now = 0;
  const call = jest.fn(answer);
  const ha = { call } as unknown as HaConnectionService;
  const admins = new AdminCheckService(ha, { now: () => now });

  return { admins, call, pass: (ms: number) => (now += ms) };
}

describe("AdminCheckService", () => {
  let warn: jest.SpyInstance;
  let log: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    log = jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it("asks HA for its users and knows the owner and the administrators", async () => {
    const { admins, call } = setUp();

    await expect(admins.check("owner")).resolves.toBe("admin");
    await expect(admins.check("admin")).resolves.toBe("admin");
    await expect(admins.check("guest")).resolves.toBe("notAdmin");
    await expect(admins.check("somebody")).resolves.toBe("notAdmin");
    expect(call).toHaveBeenCalledTimes(1);
    expect(call).toHaveBeenCalledWith({ type: "config/auth/list" });
  });

  it("knows no inactive administrator", async () => {
    const { admins } = setUp(() => Promise.resolve([OWNER, { ...ADMIN, is_active: false }]));

    await expect(admins.check("admin")).resolves.toBe("notAdmin");
  });

  it("asks once for many requests at the same time", async () => {
    const { admins, call } = setUp();

    const verdicts = await Promise.all(["admin", "guest", "owner"].map((id) => admins.check(id)));

    expect(verdicts).toEqual(["admin", "notAdmin", "admin"]);
    expect(call).toHaveBeenCalledTimes(1);
  });

  it("asks again after a minute: a right given or taken away counts from then on", async () => {
    const { admins, call, pass } = setUp();
    await admins.check("admin");
    call.mockResolvedValue([
      OWNER,
      { ...ADMIN, group_ids: ["system-users"] },
      { ...GUEST, group_ids: ["system-admin"] },
    ]);

    pass(ADMIN_TIMING.rememberMs - 1);
    await expect(admins.check("admin")).resolves.toBe("admin");
    expect(call).toHaveBeenCalledTimes(1);
    pass(1);

    await expect(admins.check("admin")).resolves.toBe("notAdmin");
    await expect(admins.check("guest")).resolves.toBe("admin");
    expect(call).toHaveBeenCalledTimes(2);
  });

  it("says when the next question is due, counted from the last question", async () => {
    let finish: (users: unknown) => void = () => undefined;
    const { admins, pass } = setUp(() => new Promise((resolve) => (finish = resolve)));
    expect(admins.dueInMs()).toBe(0);

    const verdict = admins.check("admin");
    pass(4_000);
    finish([OWNER, ADMIN]);
    await verdict;

    expect(admins.dueInMs()).toBe(ADMIN_TIMING.rememberMs - 4_000);
    pass(ADMIN_TIMING.rememberMs * 2);
    expect(admins.dueInMs()).toBe(0);
  });

  it.each([
    ["cannot be reached", AWAY],
    ["gives no answer in time", new HaTimeoutError("config/auth/list")],
    ["refuses", new HaCommandError("unauthorized", "Unauthorized")],
    ["does not know the question", new HaCommandError("unknown_command", "Unknown command.")],
  ])("does not know anybody while HA %s", async (_name, error) => {
    const { admins } = setUp(() => Promise.reject(error));

    await expect(admins.check("owner")).resolves.toBe("unknown");
  });

  it.each([[{}], [[]], [null], [[{ id: "owner" }]]])(
    "does not know anybody after the unexpected answer %j",
    async (answer) => {
      const { admins } = setUp(() => Promise.resolve(answer));

      await expect(admins.check("owner")).resolves.toBe("unknown");
    },
  );

  it("asks again only after a few seconds when HA gave no answer", async () => {
    const { admins, call, pass } = setUp(() => Promise.reject(AWAY));
    await admins.check("owner");
    await admins.check("owner");
    expect(call).toHaveBeenCalledTimes(1);

    call.mockResolvedValue([OWNER]);
    pass(ADMIN_TIMING.askAgainMs);

    await expect(admins.check("owner")).resolves.toBe("admin");
    expect(call).toHaveBeenCalledTimes(2);
  });

  it("keeps a known administrator for 15 minutes while HA is away, then nobody", async () => {
    const { admins, call, pass } = setUp();
    await admins.check("admin");
    call.mockRejectedValue(AWAY);

    pass(ADMIN_TIMING.rememberWhileAwayMs - 1);
    await expect(admins.check("admin")).resolves.toBe("admin");
    pass(1);
    await expect(admins.check("admin")).resolves.toBe("unknown");
  });

  describe("while HA takes long to answer", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    /** HA has the question; `answer` gives its answer later. */
    function setUpSlow() {
      const setup = setUp();
      let answer: (users: unknown) => void = () => undefined;
      const askSlowly = () =>
        setup.call.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));

      return { ...setup, askSlowly, answer: (users: unknown) => answer(users) };
    }

    it("lets nobody new in and does not keep the request waiting", async () => {
      const { admins, askSlowly, call } = setUpSlow();
      askSlowly();
      const first = admins.check("admin");
      await jest.advanceTimersByTimeAsync(ADMIN_TIMING.answerWithinMs);

      await expect(first).resolves.toBe("unknown");
      // At once: no new wait and no second question while HA still has the first
      await expect(admins.check("admin")).resolves.toBe("unknown");
      expect(call).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0]).toEqual([expect.stringContaining("no answer in time")]);
    });

    it("keeps a known administrator, but nobody else", async () => {
      const { admins, askSlowly, pass } = setUpSlow();
      await admins.check("admin");
      askSlowly();
      pass(ADMIN_TIMING.rememberMs);
      const verdicts = Promise.all([admins.check("admin"), admins.check("guest")]);
      await jest.advanceTimersByTimeAsync(ADMIN_TIMING.answerWithinMs);

      await expect(verdicts).resolves.toEqual(["admin", "unknown"]);
    });

    it("takes a late answer", async () => {
      const { admins, askSlowly, answer, call } = setUpSlow();
      askSlowly();
      const first = admins.check("admin");
      await jest.advanceTimersByTimeAsync(ADMIN_TIMING.answerWithinMs);
      await first;
      answer([OWNER, ADMIN, GUEST]);
      await jest.advanceTimersByTimeAsync(0);

      await expect(admins.check("admin")).resolves.toBe("admin");
      await expect(admins.check("guest")).resolves.toBe("notAdmin");
      expect(call).toHaveBeenCalledTimes(1);
    });

    it("asks again when the late answer is older than a minute", async () => {
      const { admins, askSlowly, answer, call, pass } = setUpSlow();
      askSlowly();
      const first = admins.check("admin");
      await jest.advanceTimersByTimeAsync(ADMIN_TIMING.answerWithinMs);
      await first;
      pass(ADMIN_TIMING.rememberMs);
      answer([OWNER, GUEST]);
      await jest.advanceTimersByTimeAsync(0);

      await expect(admins.check("admin")).resolves.toBe("admin");
      expect(call).toHaveBeenCalledTimes(2);
    });
  });

  it("never says 'no administrator' from an old answer", async () => {
    const { admins, call, pass } = setUp();
    await expect(admins.check("guest")).resolves.toBe("notAdmin");
    call.mockRejectedValue(AWAY);

    pass(ADMIN_TIMING.rememberMs);

    await expect(admins.check("guest")).resolves.toBe("unknown");
    await expect(admins.check("somebody")).resolves.toBe("unknown");
  });

  it("takes HA's word again as soon as it is back after a restart", async () => {
    const { admins, call, pass } = setUp();
    await admins.check("admin");
    call.mockRejectedValue(AWAY);
    pass(ADMIN_TIMING.rememberMs);
    await admins.check("admin");
    call.mockResolvedValue([OWNER]);

    pass(ADMIN_TIMING.askAgainMs);

    await expect(admins.check("admin")).resolves.toBe("notAdmin");
  });

  it("logs one line per trouble, one when it is over, and nothing about the users", async () => {
    const { admins, call, pass } = setUp(() => Promise.reject(AWAY));
    await admins.check("owner");
    pass(ADMIN_TIMING.askAgainMs);
    await admins.check("owner");
    call.mockResolvedValue([OWNER, ADMIN]);
    pass(ADMIN_TIMING.askAgainMs);
    await admins.check("owner");

    expect(warn).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledTimes(1);
    const lines = JSON.stringify([warn.mock.calls, log.mock.calls]);
    expect(lines).not.toMatch(/"owner|"admin"/);
    // HA is only away: nobody has to turn anything off
    expect(lines).not.toContain("admin_only");
  });

  it("logs one line while HA hangs, however often it is asked", async () => {
    jest.useFakeTimers();
    try {
      const { admins, call, pass } = setUp(
        () =>
          new Promise((_resolve, reject) =>
            setTimeout(
              () => reject(new HaTimeoutError('the command "config/auth/list"')),
              HA_REQUEST_TIMEOUT_MS,
            ),
          ),
      );
      for (let question = 0; question < 3; question++) {
        const verdict = admins.check("admin");
        await jest.advanceTimersByTimeAsync(HA_REQUEST_TIMEOUT_MS);
        await verdict;
        pass(ADMIN_TIMING.askAgainMs);
      }

      expect(call).toHaveBeenCalledTimes(3);
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it("logs troubles that take turns once each, and again only after HA answered", async () => {
    const { admins, call, pass } = setUp();
    const refused = new HaCommandError("unauthorized", "No");
    const askWith = async (...troubles: Error[]) => {
      for (const trouble of troubles) {
        call.mockRejectedValueOnce(trouble);
        await admins.check("admin");
        pass(ADMIN_TIMING.askAgainMs);
      }
    };

    await askWith(AWAY, refused, AWAY, refused);
    expect(warn).toHaveBeenCalledTimes(2);

    await admins.check("admin");
    pass(ADMIN_TIMING.rememberMs);
    await askWith(AWAY);
    expect(log).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(3);
  });

  it("names the switch in the log when HA answers something else", async () => {
    const { admins } = setUp(() => Promise.reject(new HaCommandError("unauthorized", "No")));

    await admins.check("owner");

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('turn off "admin_only"'));
  });
});
