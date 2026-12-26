import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { checkAdopt } from "@/core/blueprints/recipe/adopt";
import { PLACE_MODE } from "@/core/blueprints/recipe/ownEdit";
import { fetchFlow } from "@/services/editorService";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";
import { ownAdoptCheck } from "@/utils/blueprints/ownValueAt";
import type { FixedPlace } from "@/utils/blueprints/ownPlaces";
import { plainCopy } from "@/utils/plainCopy";
import type { Flow } from "@/types/editor";

vi.mock("@/services/editorService", () => ({ fetchFlow: vi.fn<() => Promise<Flow>>() }));
vi.mock("@/services/blueprintsService", async (original) => {
  const actual = await original<typeof import("@/services/blueprintsService")>();

  return {
    ...actual,
    fetchDevices: vi.fn<() => Promise<unknown>>(() => Promise.resolve([])),
  };
});
vi.mock("@/stores/blueprintsStore", () => ({
  useBlueprintsStore: () => ({ load: () => Promise.resolve(), read: () => Promise.resolve() }),
}));

/** Wait five seconds, run the music, then the kitchen lamp at 45 %. */
const kitchen = (): Flow => ({
  entityId: "automation.kitchen",
  kind: "automation",
  isEditable: true,
  entityNames: { "light.kueche": "Küche" },
  config: {
    id: "1",
    alias: "Kitchen",
    triggers: [{ trigger: "event", event_type: "button" }],
    actions: [
      { delay: "00:00:05" },
      { action: "script.music" },
      {
        action: "light.turn_on",
        target: { entity_id: "light.kueche" },
        data: { brightness_pct: 45 },
      },
    ],
  },
});

const brightnessAt = (path: string): FixedPlace => ({
  path,
  blockId: path.split(".").slice(0, -2).join("."),
  title: "Helligkeit",
  text: "",
  icon: "mdi-brightness-6",
  edit: { path: path.split("."), title: "Helligkeit" } as never,
  selector: { kind: "number", options: {} },
});

const delayAt = (path: string): FixedPlace => ({
  path,
  blockId: path.split(".").slice(0, -1).join("."),
  title: "Warten",
  text: "",
  icon: "mdi-timer-outline",
  edit: { path: path.split("."), title: "Warten" } as never,
  selector: { kind: "duration", options: {} },
});

async function started(flow: Flow = kitchen()) {
  const own = useOwnBlueprintStore();
  vi.mocked(fetchFlow).mockResolvedValueOnce(flow);
  await own.startFromEntry(flow.entityId);
  if (!own.fresh) throw new Error("no draft");
  const draft = own.fresh;
  const set = (path: (string | number)[], value: unknown) =>
    own.changeFlow(draft, { type: "set", path, value });
  const adoptCheck = () =>
    checkAdopt({
      recipe: plainCopy(draft.recipe),
      values: own.adoptValues(draft),
      config: plainCopy(draft.originFlow),
    });
  return { own, draft, set, adoptCheck };
}

const BRIGHTNESS = ["actions", 2, "data", "brightness_pct"];

describe("switching over takes the automation's own value, whatever page B did (counter-review G14)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  it("a fixed value changed 45 → 30, then required: the automation keeps 45 and runs as now", async () => {
    const { own, draft, set, adoptCheck } = await started();
    set(BRIGHTNESS, 30);

    const key = own.setMode(
      draft,
      { fixed: brightnessAt("actions.2.data.brightness_pct") },
      "required",
    );

    expect(own.adoptValues(draft)[key ?? "?"]).toBe(45);
    expect(adoptCheck()).toEqual({ isSame: true, missing: [] });
  });

  it("the same as optional: the automation keeps 45, the blueprint's default is the 30 of page B", async () => {
    const { own, draft, set, adoptCheck } = await started();
    set(BRIGHTNESS, 30);

    const key = own.setMode(
      draft,
      { fixed: brightnessAt("actions.2.data.brightness_pct") },
      "optional",
    );

    expect(draft.recipe.ingredients.find((item) => item.key === key)?.default).toBe(30);
    expect(own.adoptValues(draft)[key ?? "?"]).toBe(45);
    expect(adoptCheck().isSame).toBe(true);
  });

  it("changed, then its step moved up and another one deleted: still the automation's 45", async () => {
    const { own, draft, set } = await started();
    set(BRIGHTNESS, 30);
    own.changeFlow(draft, { type: "move", listPath: ["actions"], from: 2, to: 0 });
    own.changeFlow(draft, { type: "remove", listPath: ["actions"], index: 1 });

    const key = own.setMode(
      draft,
      { fixed: brightnessAt("actions.0.data.brightness_pct") },
      "required",
    );

    expect(own.adoptValues(draft)[key ?? "?"]).toBe(45);
    expect(JSON.stringify(draft.recipe)).not.toContain("homeace-follow");
  });

  it("changed, then moved into the branch of a new Wenn and back out: still 45", async () => {
    const { own, draft, set } = await started();
    set(BRIGHTNESS, 30);
    own.changeFlow(draft, {
      type: "insert",
      listPath: ["actions"],
      item: { if: [{ condition: "state", entity_id: "sun.sun", state: "below_horizon" }] },
    });
    own.changeFlow(draft, {
      type: "moveTo",
      from: { listPath: ["actions"], index: 2 },
      to: { listPath: ["actions", 3, "then"], index: 0 },
    });
    expect(draft.recipe.flow.actions).toHaveLength(3);

    const key = own.setMode(
      draft,
      { fixed: brightnessAt("actions.2.then.0.data.brightness_pct") },
      "required",
    );

    expect(own.adoptValues(draft)[key ?? "?"]).toBe(45);
  });

  it("changed, then the two steps before it made one place: still 45 at its new place", async () => {
    const { own, draft, set, adoptCheck } = await started();
    set(BRIGHTNESS, 30);
    const made = own.makeSlotAt(draft, {
      listPath: ["actions"],
      from: 0,
      count: 2,
      name: "Vorher",
      keepSteps: true,
    });
    expect(made?.key).toBe("vorher");

    const key = own.setMode(
      draft,
      { fixed: brightnessAt("actions.1.data.brightness_pct") },
      "required",
    );

    expect(own.adoptValues(draft)[key ?? "?"]).toBe(45);
    expect(adoptCheck().missing).toEqual([]);
  });

  it("changed, then its own step made a place left empty: the place gets the step with 45", async () => {
    const { own, draft, set, adoptCheck } = await started();
    set(BRIGHTNESS, 30);

    const made = own.makeSlotAt(draft, {
      listPath: ["actions"],
      from: 2,
      count: 1,
      name: "Licht",
      keepSteps: false,
    });

    expect(own.adoptValues(draft)[made?.key ?? "?"]).toEqual([
      {
        action: "light.turn_on",
        target: { entity_id: "light.kueche" },
        data: { brightness_pct: 45 },
      },
    ]);
    expect(adoptCheck()).toEqual({ isSame: true, missing: [] });
  });

  it("changed, kept as a place's default, back to fixed steps, then required: the automation's own", async () => {
    const { own, draft, set } = await started();
    set(["actions", 0, "delay"], "00:00:30");
    own.makeSlotAt(draft, {
      listPath: ["actions"],
      from: 0,
      count: 1,
      name: "Pause",
      keepSteps: true,
    });
    expect(draft.recipe.ingredients.at(-1)?.default).toEqual([{ delay: "00:00:30" }]);
    own.unmakeSlotAt(draft, { listPath: ["actions"], index: 0 });
    expect((draft.recipe.flow.actions as unknown[])[0]).toEqual({ delay: "00:00:30" });

    const key = own.setMode(draft, { fixed: delayAt("actions.0.delay") }, "required");

    expect(own.adoptValues(draft)[key ?? "?"]).toBe("00:00:05");
    expect(JSON.stringify(draft.recipe)).not.toContain("homeace-follow");
  });

  it("changed twice, or changed and back: always the automation's 45", async () => {
    const twice = await started();
    twice.set(BRIGHTNESS, 30);
    twice.set(BRIGHTNESS, 20);
    const key = twice.own.setMode(
      twice.draft,
      { fixed: brightnessAt("actions.2.data.brightness_pct") },
      "required",
    );
    expect(twice.own.adoptValues(twice.draft)[key ?? "?"]).toBe(45);

    setActivePinia(createPinia());
    const back = await started();
    back.set(BRIGHTNESS, 30);
    back.set(BRIGHTNESS, 45);
    const again = back.own.setMode(
      back.draft,
      { fixed: brightnessAt("actions.2.data.brightness_pct") },
      "required",
    );
    expect(back.own.adoptValues(back.draft)[again ?? "?"]).toBe(45);
    expect(back.adoptCheck()).toEqual({ isSame: true, missing: [] });
  });

  it("opened, steps moved, fixed again and opened under another key: still the automation's 45", async () => {
    const { own, draft, set } = await started();
    const first = own.setMode(
      draft,
      { fixed: brightnessAt("actions.2.data.brightness_pct") },
      "required",
    );
    own.changeFlow(draft, { type: "remove", listPath: ["actions"], index: 0 });
    own.setMode(draft, { key: first ?? "?" }, PLACE_MODE.fixed);
    set(["actions", 1, "data", "brightness_pct"], 30);
    // A new step takes the free key first; the old place then opens under another one
    own.changeFlow(draft, {
      type: "insert",
      listPath: ["actions"],
      item: { action: "light.turn_on", data: { brightness_pct: 80 } },
    });
    const taken = own.setMode(
      draft,
      { fixed: brightnessAt("actions.2.data.brightness_pct") },
      "required",
    );
    expect(taken).toBe(first);

    const second = own.setMode(
      draft,
      { fixed: brightnessAt("actions.1.data.brightness_pct") },
      "required",
    );

    expect(second).not.toBe(first);
    const values = own.adoptValues(draft);
    expect(values[second ?? "?"]).toBe(45);
    // The new step's place has no value of the automation, not the 45 its key had before
    expect(values).not.toHaveProperty(first ?? "?");
  });

  it("a step added on page B has no value of the automation: required, switching over says it is missing", async () => {
    const { own, draft, adoptCheck } = await started();
    own.changeFlow(draft, {
      type: "insert",
      listPath: ["actions"],
      item: { action: "light.turn_on", data: { brightness_pct: 45 } },
    });

    const key = own.setMode(
      draft,
      { fixed: brightnessAt("actions.3.data.brightness_pct") },
      "required",
    );

    expect(own.adoptValues(draft)).not.toHaveProperty(key ?? "?");
    expect(adoptCheck().missing).toEqual([key]);
  });

  it("a copy of a step takes the original's value of the automation: switching is free and runs differently (owner 17.12.)", async () => {
    const { own, draft, adoptCheck } = await started();
    own.changeFlow(draft, { type: "duplicate", listPath: ["actions"], index: 2 });

    const copy = own.setMode(
      draft,
      { fixed: brightnessAt("actions.3.data.brightness_pct") },
      "required",
    );
    const original = own.setMode(
      draft,
      { fixed: brightnessAt("actions.2.data.brightness_pct") },
      "required",
    );

    const values = own.adoptValues(draft);
    expect(values[copy ?? "?"]).toBe(45);
    expect(values[original ?? "?"]).toBe(45);
    // A step more than the automation has: free, but not the same
    expect(adoptCheck()).toEqual({ isSame: false, missing: [] });
  });

  it("a copy whose value page B changed afterwards still takes the original's value of the automation", async () => {
    const { own, draft, set, adoptCheck } = await started();
    own.changeFlow(draft, { type: "duplicate", listPath: ["actions"], index: 2 });
    set(["actions", 3, "data", "brightness_pct"], 80);

    const copy = own.setMode(
      draft,
      { fixed: brightnessAt("actions.3.data.brightness_pct") },
      "required",
    );

    expect(own.adoptValues(draft)[copy ?? "?"]).toBe(45);
    expect(adoptCheck().missing).toEqual([]);
  });

  it("a copy of a step added on page B stood nowhere in the automation: still missing", async () => {
    const { own, draft, adoptCheck } = await started();
    own.changeFlow(draft, {
      type: "insert",
      listPath: ["actions"],
      item: { action: "light.turn_on", data: { brightness_pct: 45 } },
    });
    own.changeFlow(draft, { type: "duplicate", listPath: ["actions"], index: 3 });

    const copy = own.setMode(
      draft,
      { fixed: brightnessAt("actions.4.data.brightness_pct") },
      "required",
    );

    expect(own.adoptValues(draft)).not.toHaveProperty(copy ?? "?");
    expect(adoptCheck().missing).toEqual([copy]);
  });

  it("a step disabled and enabled again keeps its place in the automation", async () => {
    const { own, draft, set } = await started();
    set(BRIGHTNESS, 30);
    own.changeFlow(draft, { type: "toggle", listPath: ["actions"], index: 2 });
    expect((draft.recipe.flow.actions as { enabled?: boolean }[])[2]?.enabled).toBe(false);
    own.changeFlow(draft, { type: "toggle", listPath: ["actions"], index: 2 });
    expect((draft.recipe.flow.actions as { enabled?: boolean }[])[2]).not.toHaveProperty("enabled");

    const key = own.setMode(
      draft,
      { fixed: brightnessAt("actions.2.data.brightness_pct") },
      "required",
    );

    expect(own.adoptValues(draft)[key ?? "?"]).toBe(45);
  });
});

describe("a step keeps its place in the automation by its plain values (G14 review, H1)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  it("way A: required, a step moved, fixed, made a place with its steps and back, required: 5 s", async () => {
    const { own, draft, adoptCheck } = await started();
    const first = own.setMode(draft, { fixed: delayAt("actions.0.delay") }, "required");
    own.changeFlow(draft, { type: "move", listPath: ["actions"], from: 2, to: 1 });
    own.setMode(draft, { key: first ?? "?" }, PLACE_MODE.fixed);
    own.makeSlotAt(draft, {
      listPath: ["actions"],
      from: 0,
      count: 1,
      name: "Pause",
      keepSteps: true,
    });
    own.unmakeSlotAt(draft, { listPath: ["actions"], index: 0 });

    const again = own.setMode(draft, { fixed: delayAt("actions.0.delay") }, "required");

    expect(again).toBe(first);
    expect(own.adoptValues(draft)[again ?? "?"]).toBe("00:00:05");
    expect(adoptCheck().missing).toEqual([]);
  });

  it("way B: a wait written as {days: 1}, set on page B in another form, required: the automation's", async () => {
    const flow = kitchen();
    (flow.config.actions as Record<string, unknown>[])[0] = { delay: { days: 1 } };
    const { own, draft, set, adoptCheck } = await started(flow);
    set(["actions", 0, "delay"], { hours: 24, minutes: 3, seconds: 0 });

    const key = own.setMode(draft, { fixed: delayAt("actions.0.delay") }, "required");

    expect(own.adoptValues(draft)[key ?? "?"]).toEqual({ days: 1 });
    expect(adoptCheck()).toEqual({ isSame: true, missing: [] });
  });

  it("a step that lost its place made a place: it holds the automation's 5 s, not page B's 9 s (H6)", async () => {
    const { own, draft, set } = await started();
    const first = own.setMode(draft, { fixed: delayAt("actions.0.delay") }, "required");
    own.changeFlow(draft, { type: "move", listPath: ["actions"], from: 2, to: 1 });
    own.setMode(draft, { key: first ?? "?" }, PLACE_MODE.fixed);
    set(["actions", 0, "delay"], "00:00:09");

    const made = own.makeSlotAt(draft, {
      listPath: ["actions"],
      from: 0,
      count: 1,
      name: "Pause",
      keepSteps: true,
    });

    // Page B's 9 s are the blueprint's default; the automation keeps its own 5 s
    expect(draft.recipe.ingredients.find((item) => item.key === made?.key)?.default).toEqual([
      { delay: "00:00:09" },
    ]);
    expect(own.adoptValues(draft)[made?.key ?? "?"]).toEqual([{ delay: "00:00:05" }]);
  });
});

describe("a field page B added to a step of the automation (G14 review, H2, owner 17.12.)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  const transitionAt = (path: string): FixedPlace => ({
    ...brightnessAt(path),
    title: "Übergang",
    edit: { path: path.split("."), title: "Übergang" } as never,
  });

  it("required: page B's value, switching is free and runs differently", async () => {
    const { own, draft, set, adoptCheck } = await started();
    set(["actions", 2, "data", "transition"], 5);

    const key = own.setMode(
      draft,
      { fixed: transitionAt("actions.2.data.transition") },
      "required",
    );

    expect(own.adoptValues(draft)[key ?? "?"]).toBe(5);
    expect(adoptCheck()).toEqual({ isSame: false, missing: [] });
  });

  it("a value the automation has in the same step still wins", async () => {
    const { own, draft, set } = await started();
    set(["actions", 2, "data", "transition"], 5);
    set(BRIGHTNESS, 30);

    const key = own.setMode(
      draft,
      { fixed: brightnessAt("actions.2.data.brightness_pct") },
      "required",
    );

    expect(own.adoptValues(draft)[key ?? "?"]).toBe(45);
  });

  it("required, fixed again, changed on page B, required again: page B's value now, not the first (H5)", async () => {
    const { own, draft, set } = await started();
    set(["actions", 2, "data", "transition"], 5);
    const first = own.setMode(
      draft,
      { fixed: transitionAt("actions.2.data.transition") },
      "required",
    );
    own.setMode(draft, { key: first ?? "?" }, PLACE_MODE.fixed);
    set(["actions", 2, "data", "transition"], 10);

    const again = own.setMode(
      draft,
      { fixed: transitionAt("actions.2.data.transition") },
      "required",
    );

    expect(again).toBe(first);
    expect(own.adoptValues(draft)[again ?? "?"]).toBe(10);
  });
});

/** A notification with an empty title: the automation's own value there is `""`. */
const notice = (): Flow => ({
  ...kitchen(),
  entityId: "automation.notice",
  config: {
    id: "2",
    alias: "Notice",
    triggers: [{ trigger: "event", event_type: "button" }],
    actions: [{ action: "persistent_notification.create", data: { title: "", message: "Hi" } }],
  },
});

const titleAt = (path: string): FixedPlace => ({
  path,
  blockId: path.split(".").slice(0, -2).join("."),
  title: "Titel",
  text: "",
  icon: "mdi-format-title",
  edit: { path: path.split("."), title: "Titel" } as never,
  selector: { kind: "text", options: {} },
});

describe("an empty value of the automation is its own, not missing (counter-review G1, side point)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  /** Started from the notice and saved: switching over is checked only then. */
  async function saved() {
    const start = await started(notice());
    start.draft.savedAs = { domain: "automation", path: "homeace/notice.yaml" };
    return start;
  }

  it("required: the automation has the place, only empty; switching names it as empty", async () => {
    const { own, draft } = await saved();

    const key = own.setMode(draft, { fixed: titleAt("actions.0.data.title") }, "required") ?? "?";

    expect(draft.thingValues).toHaveProperty(key, "");
    // Empty counts as no value, as in the form and in the backend (`cleanValues`)
    expect(own.adoptValues(draft)).not.toHaveProperty(key);
    expect(ownAdoptCheck(draft, own.adoptValues)).toEqual({
      isSame: false,
      missing: [key],
      isEmpty: true,
    });
  });

  it("a target of the automation that names nothing is empty too (counter-review finding 6)", async () => {
    const { own, draft } = await saved();
    const key = own.setMode(draft, { fixed: titleAt("actions.0.data.title") }, "required") ?? "?";
    const made = draft.recipe.ingredients.find((item) => item.key === key)!;
    made.selector = { kind: "target", options: {} };
    draft.thingValues[key] = { entity_id: [] };

    expect(own.adoptValues(draft)).not.toHaveProperty(key);
    expect(ownAdoptCheck(draft, own.adoptValues)).toMatchObject({ missing: [key], isEmpty: true });
  });

  it("an empty step added on page B: the automation has no value there, it is missing", async () => {
    const { own, draft } = await saved();
    own.changeFlow(draft, {
      type: "insert",
      listPath: ["actions"],
      item: { action: "persistent_notification.create", data: { title: "", message: "Ho" } },
    });

    const key = own.setMode(draft, { fixed: titleAt("actions.1.data.title") }, "required") ?? "?";

    expect(draft.thingValues).not.toHaveProperty(key);
    expect(ownAdoptCheck(draft, own.adoptValues)).toMatchObject({ missing: [key], isEmpty: false });
  });

  it("optional with the empty value as default: switching runs exactly as now", async () => {
    const { own, draft } = await saved();

    own.setMode(draft, { fixed: titleAt("actions.0.data.title") }, "optional");

    expect(ownAdoptCheck(draft, own.adoptValues)).toEqual({
      isSame: true,
      missing: [],
      isEmpty: false,
    });
  });

  it("before saving: the same check, so the save line can say it first (G14 review, H3)", async () => {
    const { own, draft } = await saved();
    draft.savedAs = null;
    const key = own.setMode(draft, { fixed: titleAt("actions.0.data.title") }, "required") ?? "?";

    expect(ownAdoptCheck(draft, own.adoptValues)).toEqual({
      isSame: false,
      missing: [key],
      isEmpty: true,
    });
    expect(ownAdoptCheck(null, own.adoptValues)).toEqual({
      isSame: false,
      missing: [],
      isEmpty: false,
    });
  });
});
