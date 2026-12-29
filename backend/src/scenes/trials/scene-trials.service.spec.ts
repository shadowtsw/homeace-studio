import { BadRequestException, Logger } from "@nestjs/common";

import type { HaContext, HaState } from "../../ha/ha.types";
import type { SceneRepository } from "../repositories/scene.repository";
import type { SceneValue } from "../scene.model";
import { MOVE_MS, RECENT_MS, REPORT_MS } from "./device-records";
import { END_LOGIN_MS, SceneTrialsService } from "./scene-trials.service";

const EVENING = "scene.evening";
const MOVIE = "scene.movie";
const LAMP = "light.lamp";
const DESK = "light.desk";
const COVER = "cover.blind";
const LOCK = "lock.door";
/** Two pages, or two stays in a scene. */
const ONE = "trial-one";
const TWO = "trial-two";

type Home = Record<string, SceneValue>;

const dimmed = (brightness: number): SceneValue => ({ state: "on", brightness });

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => (resolve = done));

  return { promise, resolve };
}

/** Lets everything run that waits for nothing but promises. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

/** A small home whose devices answer as the test says: at once, rounded, late or not at all. */
function setup(home: Home) {
  const states = new Map(Object.entries(home));
  /** When the state changed last, as HA counts it: not for a new brightness alone. */
  const changedAt = new Map<string, number>();
  /** What wrote the state: a call of ours, a person in HA, or (none) the device itself. */
  const contexts = new Map<string, HaContext>();
  const applied: Home[] = [];
  let now = 0;
  const setState = (id: string, value: SceneValue, context?: HaContext): void => {
    if (states.get(id)?.state !== value.state) changedAt.set(id, now);
    states.set(id, value);
    if (context) contexts.set(id, context);
    else contexts.delete(id);
  };
  const callOf = (id: string): HaContext => ({ id, parent_id: null, user_id: "somebody" });
  const ha = {
    /** What a device makes of what it is told. */
    react: (_id: string, value: SceneValue): SceneValue => value,
    /** Runs before HA switches anything. */
    beforeApply: () => Promise.resolve(),
  };
  const repository = {
    loadStates: () =>
      Promise.resolve(
        [...states].map(
          ([entity_id, { state, ...attributes }]) =>
            ({
              entity_id,
              state,
              attributes,
              last_changed: new Date(changedAt.get(entity_id) ?? 0).toISOString(),
              context: contexts.get(entity_id),
            }) as unknown as HaState,
        ),
      ),
    apply: async (entities: Home) => {
      const context = callOf(`call-${applied.push(entities)}`);
      await ha.beforeApply();
      for (const [id, value] of Object.entries(entities)) {
        if (states.get(id)?.state === "unavailable") continue;
        setState(id, ha.react(id, value), context);
      }
      return context.id;
    },
  } as unknown as SceneRepository;
  const trials = new SceneTrialsService(repository, () => now);

  return {
    trials,
    ha,
    applied,
    stateOf: (id: string) => states.get(id),
    /** Somebody else, or the device itself. */
    change: (id: string, value: SceneValue) => setState(id, value),
    /** A person in HA: the state names the call, with the user. */
    byHand: (id: string, value: SceneValue) => setState(id, value, callOf("by-hand")),
    pass: (ms: number) => (now += ms),
  };
}

const show = (trialId: string, entities: Home, sceneId = EVENING) => ({
  sceneId,
  trialId,
  entities,
});
const back = (trialId: string, deviceIds?: string[], sceneId = EVENING) => ({
  sceneId,
  trialId,
  deviceIds,
});

describe("SceneTrialsService", () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  it("puts the devices back to how they were, also after live edits", async () => {
    const { trials, stateOf } = setup({ [LAMP]: dimmed(10), [DESK]: { state: "off" } });

    await trials.preview(show(ONE, { [LAMP]: dimmed(100), [DESK]: dimmed(100) }));
    await trials.preview(show(ONE, { [LAMP]: dimmed(150) }));
    expect(stateOf(LAMP)).toEqual(dimmed(150));
    await trials.restore(back(ONE));

    expect(stateOf(LAMP)).toEqual(dimmed(10));
    expect(stateOf(DESK)).toEqual({ state: "off" });
  });

  it("puts back only the device that was tried", async () => {
    const { trials, stateOf } = setup({ [LAMP]: dimmed(10), [DESK]: dimmed(20) });
    await trials.preview(show(ONE, { [LAMP]: dimmed(100), [DESK]: dimmed(100) }));

    await trials.restore(back(ONE, [LAMP]));

    expect([stateOf(LAMP), stateOf(DESK)]).toEqual([dimmed(10), dimmed(100)]);
  });

  it("switches nothing when a value could not be HA's", async () => {
    const { trials, applied } = setup({ [LAMP]: dimmed(10) });

    await expect(
      trials.preview(show(ONE, { [LAMP]: dimmed(1), "light.Bad": dimmed(1) })),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(applied).toEqual([]);
  });

  it("keeps working for a page from before the update, which names no trial", async () => {
    const { trials, stateOf, pass } = setup({ [LAMP]: dimmed(10) });

    for (const brightness of [100, 200]) {
      await trials.preview({ sceneId: EVENING, entities: { [LAMP]: dimmed(brightness) } });
      expect(stateOf(LAMP)).toEqual(dimmed(brightness));
      await trials.restore({ sceneId: EVENING });
      expect(stateOf(LAMP)).toEqual(dimmed(10));
      pass(MOVE_MS + 1);
    }
  });

  describe("a trial nobody ended (the tab crashed), then a new one", () => {
    it("goes back to how the device was before the first, although the lamp rounds", async () => {
      const { trials, ha, stateOf, pass } = setup({ [LAMP]: { state: "off" } });
      ha.react = (_id, value) => (value.state === "on" ? dimmed(54) : value);
      await trials.preview(show(ONE, { [LAMP]: dimmed(51) }));
      pass(MOVE_MS + 1);

      await trials.preview(show(TWO, { [LAMP]: dimmed(200) }));
      await trials.restore(back(TWO));

      expect(stateOf(LAMP)).toEqual({ state: "off" });
    });

    it("counts what somebody set meanwhile as the new state before", async () => {
      const { trials, change, stateOf, pass } = setup({ [LAMP]: { state: "off" } });
      await trials.preview(show(ONE, { [LAMP]: dimmed(51) }));
      pass(MOVE_MS + 1);
      change(LAMP, dimmed(180));

      await trials.preview(show(TWO, { [LAMP]: dimmed(51) }));
      await trials.restore(back(TWO));

      expect(stateOf(LAMP)).toEqual(dimmed(180));
    });

    it("counts it also when somebody switched it off and later on again", async () => {
      const { trials, change, stateOf, pass } = setup({ [LAMP]: { state: "off" } });
      await trials.preview(show(ONE, { [LAMP]: dimmed(100) }));
      pass(MOVE_MS + 1);
      change(LAMP, { state: "off" });
      pass(1);
      change(LAMP, dimmed(100));

      await trials.preview(show(TWO, { [LAMP]: dimmed(100) }));
      await trials.restore(back(TWO));

      expect(stateOf(LAMP)).toEqual(dimmed(100));
    });

    it("never takes a value still on its way for the state before", async () => {
      const home = { [LAMP]: dimmed(10), [COVER]: { state: "closed", current_position: 0 } };
      const { trials, change, stateOf, pass } = setup(home);
      const open = { state: "open", current_position: 100 };
      await trials.preview(show(ONE, { [LAMP]: dimmed(200), [COVER]: open }));
      change(LAMP, dimmed(90));
      change(COVER, { state: "opening", current_position: 40 });
      pass(REPORT_MS);
      await trials.preview(show(TWO, { [LAMP]: dimmed(200) }));
      pass(REPORT_MS);
      await trials.preview(show(TWO, { [COVER]: open }));

      await trials.restore(back(TWO));

      expect(stateOf(LAMP)).toEqual(home[LAMP]);
      expect(stateOf(COVER)).toEqual(home[COVER]);
    });

    it("keeps the state before while the device is unavailable", async () => {
      const { trials, change, stateOf, pass } = setup({ [LAMP]: dimmed(10) });
      await trials.preview(show(ONE, { [LAMP]: dimmed(100) }));
      pass(MOVE_MS + 1);
      change(LAMP, { state: "unavailable" });
      await trials.preview(show(TWO, { [LAMP]: dimmed(100) }));
      change(LAMP, dimmed(100));

      await trials.restore(back(TWO));

      expect(stateOf(LAMP)).toEqual(dimmed(10));
    });

    it("compares with the last live edit, not with the first value", async () => {
      const { trials, stateOf, pass } = setup({ [LAMP]: dimmed(10) });
      await trials.preview(show(ONE, { [LAMP]: dimmed(100) }));
      await trials.preview(show(ONE, { [LAMP]: dimmed(180) }));
      pass(MOVE_MS + 1);

      await trials.preview(show(TWO, { [LAMP]: dimmed(180) }));
      await trials.restore(back(TWO));

      expect(stateOf(LAMP)).toEqual(dimmed(10));
    });
  });

  it("decides per device: one tried later is new, the first one's trial goes on", async () => {
    const { trials, change, stateOf } = setup({ [LAMP]: dimmed(10), [DESK]: dimmed(20) });
    await trials.preview(show(ONE, { [LAMP]: dimmed(100) }));
    change(DESK, dimmed(60));

    await trials.preview(show(ONE, { [DESK]: dimmed(100) }));
    await trials.restore(back(ONE));

    expect([stateOf(LAMP), stateOf(DESK)]).toEqual([dimmed(10), dimmed(60)]);
  });

  it("keeps no state for a device that has none, and leaves it alone afterwards", async () => {
    const { trials, applied } = setup({ [LAMP]: { state: "unavailable" }, [DESK]: dimmed(20) });

    await trials.preview(show(ONE, { [LAMP]: dimmed(100), [DESK]: dimmed(100) }));
    await trials.restore(back(ONE));

    expect(applied[1]).toEqual({ [DESK]: dimmed(20) });
  });

  it.each([
    ["a day after", 24 * 60 * 60_000],
    ["right after", REPORT_MS],
  ])("never unlocks the door as it was before a trial that is over, %s it", async (_, later) => {
    const locked = { state: "locked" };
    const { trials, change, stateOf, pass } = setup({ [LOCK]: { state: "unlocked" } });
    await trials.preview(show(ONE, { [LOCK]: locked }));
    await trials.restore(back(ONE));
    expect(stateOf(LOCK)).toEqual({ state: "unlocked" });
    // Locked at the door, then out of reach: nobody can tell any more what is right
    pass(later);
    change(LOCK, { state: "unavailable" });

    await trials.preview(show(TWO, { [LOCK]: locked }));
    change(LOCK, locked);
    await trials.restore(back(TWO));

    expect(stateOf(LOCK)).toEqual(locked);
  });

  describe("two trials of the same device", () => {
    it.each([
      ["the first ends first", [back(ONE), back(TWO, [], MOVIE)]],
      ["the second ends first", [back(TWO, [], MOVIE), back(ONE)]],
    ])("ends as before both: %s", async (_name, waysBack) => {
      const { trials, stateOf, pass } = setup({ [LAMP]: dimmed(10) });
      await trials.preview(show(ONE, { [LAMP]: dimmed(100) }));
      pass(MOVE_MS + 1);
      await trials.preview(show(TWO, { [LAMP]: dimmed(200) }, MOVIE));

      for (const wayBack of waysBack) await trials.restore(wayBack);

      expect(stateOf(LAMP)).toEqual(dimmed(10));
    });

    it("leaves the device to the one that switched it last", async () => {
      const { trials, stateOf } = setup({ [LAMP]: dimmed(10), [DESK]: dimmed(20) });
      await trials.preview(show(ONE, { [LAMP]: dimmed(100), [DESK]: dimmed(100) }));
      await trials.preview(show(TWO, { [LAMP]: dimmed(200) }, MOVIE));

      await trials.restore(back(ONE));

      expect([stateOf(LAMP), stateOf(DESK)]).toEqual([dimmed(200), dimmed(20)]);
    });

    it("works for the same scene in two tabs, the first one edited again", async () => {
      const { trials, stateOf } = setup({ [LAMP]: dimmed(10) });
      await trials.preview(show(ONE, { [LAMP]: dimmed(100) }));
      await trials.preview(show(TWO, { [LAMP]: dimmed(100) }));
      await trials.preview(show(ONE, { [LAMP]: dimmed(150) }));

      await trials.restore(back(TWO));
      expect(stateOf(LAMP)).toEqual(dimmed(150));
      await trials.restore(back(ONE));

      expect(stateOf(LAMP)).toEqual(dimmed(10));
    });

    it("starts anew when the other one put the device back meanwhile", async () => {
      const { trials, change, stateOf, pass } = setup({ [LAMP]: dimmed(10) });
      await trials.preview(show(ONE, { [LAMP]: dimmed(100) }));
      await trials.preview(show(TWO, { [LAMP]: dimmed(200) }));
      await trials.restore(back(TWO));
      pass(MOVE_MS + 1);
      change(LAMP, dimmed(66));

      await trials.preview(show(ONE, { [LAMP]: dimmed(100) }));
      await trials.restore(back(ONE));

      expect(stateOf(LAMP)).toEqual(dimmed(66));
    });
  });

  describe("one after the other", () => {
    it("lets a new trial wait until the way back of the one before is done", async () => {
      const { trials, ha, stateOf } = setup({ [LAMP]: dimmed(10) });
      await trials.preview(show(ONE, { [LAMP]: dimmed(100) }));
      const gate = deferred();
      ha.beforeApply = () => gate.promise;

      const isBack = trials.restore(back(ONE));
      const isShown = trials.preview(show(TWO, { [LAMP]: dimmed(200) }));
      await settle();
      gate.resolve();
      await Promise.all([isBack, isShown]);
      expect(stateOf(LAMP)).toEqual(dimmed(200));
      await trials.restore(back(TWO));

      expect(stateOf(LAMP)).toEqual(dimmed(10));
    });

    it("knows the state before while the lamp still goes back slowly", async () => {
      const { trials, change, stateOf } = setup({ [LAMP]: dimmed(10) });
      await trials.preview(show(ONE, { [LAMP]: dimmed(100) }));
      await trials.restore(back(ONE));
      // HA answered, the lamp still reports what was tried
      change(LAMP, dimmed(100));

      await trials.preview(show(TWO, { [LAMP]: dimmed(200) }));
      await trials.restore(back(TWO));

      expect(stateOf(LAMP)).toEqual(dimmed(10));
    });

    it("believes a person at once who moved the lamp right after the way back", async () => {
      const { trials, byHand, stateOf } = setup({ [LAMP]: dimmed(200) });
      await trials.preview(show(ONE, { [LAMP]: dimmed(50) }));
      await trials.restore(back(ONE));
      byHand(LAMP, dimmed(120));

      await trials.preview(show(TWO, { [LAMP]: dimmed(50) }));
      await trials.restore(back(TWO));

      expect(stateOf(LAMP)).toEqual(dimmed(120));
    });

    it("takes no call of its own for a person, also one HA never answered", async () => {
      const { trials, ha, byHand, stateOf } = setup({ [LAMP]: dimmed(200) });
      ha.beforeApply = () => {
        // HA carried it out, but its answer with the name of the call got lost
        byHand(LAMP, dimmed(50));
        return Promise.reject(new Error("timeout"));
      };
      await expect(trials.preview(show(ONE, { [LAMP]: dimmed(50) }))).rejects.toThrow("timeout");
      ha.beforeApply = () => Promise.resolve();

      await trials.preview(show(TWO, { [LAMP]: dimmed(80) }));
      await trials.restore(back(TWO));

      expect(stateOf(LAMP)).toEqual(dimmed(200));
    });

    it("lets other devices not wait", async () => {
      const { trials, ha, stateOf } = setup({ [LAMP]: dimmed(10), [DESK]: dimmed(20) });
      const gate = deferred();
      ha.beforeApply = () => gate.promise;
      const slow = trials.preview(show(ONE, { [LAMP]: dimmed(100) }));
      await settle();
      ha.beforeApply = () => Promise.resolve();

      await trials.preview(show(TWO, { [DESK]: dimmed(200) }, MOVIE));

      expect(stateOf(DESK)).toEqual(dimmed(200));
      gate.resolve();
      await slow;
    });

    it("sends only the newest of the live edits that waited for a slow device", async () => {
      const { trials, ha, applied } = setup({ [LAMP]: dimmed(10) });
      const gate = deferred();
      ha.beforeApply = () => gate.promise;

      const sending = [100, 120, 140, 160].map((brightness, index) =>
        settle().then(() => trials.preview(show(ONE, { [LAMP]: dimmed(brightness + index) }))),
      );
      await settle();
      await settle();
      gate.resolve();
      await Promise.all(sending);

      expect(applied.at(-1)).toEqual({ [LAMP]: dimmed(163) });
      expect(applied.length).toBeLessThan(4);
    });

    it("switches nothing when a preview arrives after its own way back", async () => {
      const { trials, applied, stateOf } = setup({ [LAMP]: dimmed(10) });

      await trials.restore(back(ONE));
      await trials.preview(show(ONE, { [LAMP]: dimmed(100) }));

      expect(applied).toEqual([]);
      expect(stateOf(LAMP)).toEqual(dimmed(10));
    });
  });

  describe("the login ends (HomeAce in its own container)", () => {
    const ANNA = { sessionId: "anna-1", userId: "anna" };
    const TIM = { sessionId: "tim-1", userId: "tim" };
    /** Anna logs out; Tim's session is the only one left. */
    const annaLeaves = { login: ANNA, isAlive: (id: string) => id === TIM.sessionId };

    afterEach(() => void jest.useRealTimers());

    it("puts back every trial of that login, and nobody else's", async () => {
      const { trials, stateOf } = setup({ [LAMP]: dimmed(10), [DESK]: dimmed(20) });
      await trials.preview({ ...show(ONE, { [LAMP]: dimmed(100) }), login: ANNA });
      await trials.preview({ ...show(TWO, { [DESK]: dimmed(200) }, MOVIE), login: TIM });

      expect(await trials.endLogin(annaLeaves)).toBe(true);

      expect([stateOf(LAMP), stateOf(DESK)]).toEqual([dimmed(10), dimmed(200)]);
    });

    it("leaves a device to the other person who switched it since", async () => {
      const { trials, stateOf } = setup({ [LAMP]: dimmed(10) });
      await trials.preview({ ...show(ONE, { [LAMP]: dimmed(100) }), login: ANNA });
      await trials.preview({ ...show(TWO, { [LAMP]: dimmed(200) }, MOVIE), login: TIM });

      expect(await trials.endLogin(annaLeaves)).toBe(true);
      expect(stateOf(LAMP)).toEqual(dimmed(200));
      await trials.restore(back(TWO, [], MOVIE));

      expect(stateOf(LAMP)).toEqual(dimmed(10));
    });

    it("counts a trial from before „Neu anmelden“, when that session is over", async () => {
      const { trials, stateOf } = setup({ [LAMP]: dimmed(10), [DESK]: dimmed(20) });
      const phone = { ...ANNA, sessionId: "anna-phone" };
      const before = { ...ANNA, sessionId: "anna-0" };
      await trials.preview({ ...show(ONE, { [LAMP]: dimmed(100) }), login: before });
      await trials.preview({ ...show(TWO, { [DESK]: dimmed(200) }, MOVIE), login: phone });

      await trials.endLogin({ login: ANNA, isAlive: (id) => id === phone.sessionId });

      expect([stateOf(LAMP), stateOf(DESK)]).toEqual([dimmed(10), dimmed(200)]);
    });

    it("switches nothing for a preview that comes after it", async () => {
      const { trials, applied } = setup({ [LAMP]: dimmed(10) });

      await trials.endLogin(annaLeaves);
      await trials.preview({ ...show(ONE, { [LAMP]: dimmed(100) }), login: ANNA });

      expect(applied).toEqual([]);
    });

    it("puts back what a preview still on its way switches", async () => {
      const { trials, ha, stateOf } = setup({ [LAMP]: dimmed(10) });
      const gate = deferred();
      ha.beforeApply = () => gate.promise;
      const showing = trials.preview({ ...show(ONE, { [LAMP]: dimmed(100) }), login: ANNA });
      await settle();
      ha.beforeApply = () => Promise.resolve();

      const ending = trials.endLogin(annaLeaves);
      gate.resolve();
      await showing;

      expect(await ending).toBe(true);
      expect(stateOf(LAMP)).toEqual(dimmed(10));
    });

    it("leaves a device of a forgotten trial alone that somebody changed since", async () => {
      const { trials, change, stateOf, pass } = setup({ [LAMP]: dimmed(10), [DESK]: dimmed(20) });
      const both = { [LAMP]: dimmed(100), [DESK]: dimmed(100) };
      await trials.preview({ ...show(ONE, both), login: ANNA });
      pass(RECENT_MS + 1);
      change(DESK, dimmed(50));

      expect(await trials.endLogin(annaLeaves)).toBe(true);

      expect([stateOf(LAMP), stateOf(DESK)]).toEqual([dimmed(10), dimmed(50)]);
    });

    it("leaves it alone also when it was off meanwhile and shows the tried value again", async () => {
      const { trials, change, stateOf, pass } = setup({ [LAMP]: { state: "off" } });
      await trials.preview({ ...show(ONE, { [LAMP]: dimmed(100) }), login: ANNA });
      pass(RECENT_MS);
      change(LAMP, { state: "off" });
      pass(1);
      change(LAMP, dimmed(100));

      await expect(trials.endLogin({ login: ANNA, isAlive: () => false })).resolves.toBe(true);

      expect(stateOf(LAMP)).toEqual(dimmed(100));
    });

    it("says when HA refuses, and forgets the trial: nobody puts it back later", async () => {
      const { trials, ha, applied } = setup({ [LAMP]: dimmed(10) });
      await trials.preview({ ...show(ONE, { [LAMP]: dimmed(100) }), login: ANNA });
      ha.beforeApply = () => Promise.reject(new Error("away"));

      expect(await trials.endLogin(annaLeaves)).toBe(false);
      ha.beforeApply = () => Promise.resolve();
      await trials.restore(back(ONE));

      expect(applied).toHaveLength(2);
    });

    it("waits no longer than the limit, and does not start later either", async () => {
      jest.useFakeTimers({ doNotFake: ["setImmediate"] });
      const { trials, ha, applied } = setup({ [LAMP]: dimmed(10) });
      const gate = deferred();
      ha.beforeApply = () => gate.promise;
      void trials.preview({ ...show(ONE, { [LAMP]: dimmed(100) }), login: ANNA });
      await settle();
      const ended = jest.fn();

      const ending = trials.endLogin(annaLeaves).then(ended);
      await jest.advanceTimersByTimeAsync(END_LOGIN_MS - 1);
      expect(ended).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(1);
      await ending;
      expect(ended).toHaveBeenCalledWith(false);

      gate.resolve();
      await settle();
      expect(applied).toHaveLength(1);
    });
  });

  describe("Home Assistant does not answer", () => {
    it("still puts back what a failed preview may have switched", async () => {
      const { trials, ha, change, stateOf } = setup({ [LAMP]: dimmed(10) });
      ha.beforeApply = () => {
        change(LAMP, dimmed(100));
        return Promise.reject(new Error("timeout"));
      };
      await expect(trials.preview(show(ONE, { [LAMP]: dimmed(100) }))).rejects.toThrow("timeout");
      ha.beforeApply = () => Promise.resolve();

      await trials.restore(back(ONE));

      expect(stateOf(LAMP)).toEqual(dimmed(10));
    });

    it("keeps the state before when the way back fails, and goes on with the trial", async () => {
      const { trials, ha, stateOf } = setup({ [LAMP]: dimmed(10) });
      await trials.preview(show(ONE, { [LAMP]: dimmed(100) }));
      ha.beforeApply = () => Promise.reject(new Error("timeout"));
      await expect(trials.restore(back(ONE))).rejects.toThrow("timeout");
      ha.beforeApply = () => Promise.resolve();

      await trials.preview(show(ONE, { [LAMP]: dimmed(150) }));
      expect(stateOf(LAMP)).toEqual(dimmed(150));
      await trials.restore(back(ONE));

      expect(stateOf(LAMP)).toEqual(dimmed(10));
    });
  });
});
