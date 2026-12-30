import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

import { fetchEntities } from "@/services/editorService";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";

vi.mock("@/services/editorService", () => ({
  fetchEntities: vi.fn<() => Promise<EntityOption[]>>(),
}));

function option(entityId: string): EntityOption {
  return { entityId } as EntityOption;
}

/** An answer that arrives only when the test says so, to make loads overlap on purpose. */
function later<T>(): { promise: Promise<T>; arrive: (value: T) => void } {
  let arrive!: (value: T) => void;
  const promise = new Promise<T>((resolve) => (arrive = resolve));

  return { promise, arrive };
}

const idsOf = (entities: EntityOption[]): string[] => entities.map((entity) => entity.entityId);

describe("lookupsStore.loadEntities", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchEntities).mockReset();
  });

  it("runs one load at a time and loads once more after it, so the newest answer wins", async () => {
    const first = later<EntityOption[]>();
    const second = later<EntityOption[]>();
    vi.mocked(fetchEntities).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const lookups = useLookupsStore();

    // Three live updates while the first load is still on its way
    const loads = [
      lookups.loadEntities(true),
      lookups.loadEntities(true),
      lookups.loadEntities(true),
    ];
    first.arrive([option("light.old")]);
    await vi.waitFor(() => expect(fetchEntities).toHaveBeenCalledTimes(2));
    second.arrive([option("light.new")]);
    await Promise.all(loads);

    expect(fetchEntities).toHaveBeenCalledTimes(2);
    expect(idsOf(lookups.entities)).toEqual(["light.new"]);
  });

  it("waits for a running load without loading again when nothing fresh is needed", async () => {
    const first = later<EntityOption[]>();
    vi.mocked(fetchEntities).mockReturnValueOnce(first.promise);
    const lookups = useLookupsStore();

    const loads = [lookups.loadEntities(), lookups.loadEntities()];
    first.arrive([option("light.only")]);
    await Promise.all(loads);

    expect(fetchEntities).toHaveBeenCalledTimes(1);
    expect(idsOf(lookups.entities)).toEqual(["light.only"]);
  });

  it("loads again after a failed load", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(fetchEntities)
      .mockRejectedValueOnce(new Error("HA away"))
      .mockResolvedValueOnce([option("light.back")]);
    const lookups = useLookupsStore();

    await lookups.loadEntities(true);
    await lookups.loadEntities(true);

    expect(idsOf(lookups.entities)).toEqual(["light.back"]);
  });
});

describe("lookupsStore.applyStates (0.17-Fund 12)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("writes new values into the loaded entities in place and leaves unknown ones out", () => {
    const lookups = useLookupsStore();
    lookups.entities = [
      { entityId: "sensor.temp", state: "21", unit: "°C", deviceClass: null } as EntityOption,
      { entityId: "event.knopf", state: "alt", unit: null, deviceClass: null } as EntityOption,
    ];
    const temp = lookups.entities[0];

    lookups.applyStates([
      { entityId: "sensor.temp", state: "22", unit: "°C", deviceClass: "temperature" },
      { entityId: "event.knopf", state: "neu", unit: null, deviceClass: null, eventType: "press" },
      { entityId: "sensor.neu", state: "1", unit: null, deviceClass: null },
    ]);

    expect(lookups.entities[0]).toBe(temp);
    expect(
      lookups.entities.map((entity) => [entity.state, entity.deviceClass, entity.eventType]),
    ).toEqual([
      ["22", "temperature", undefined],
      ["neu", null, "press"],
    ]);
  });

  it("hides the value of a helper that became a password, and shows it when it is none again", () => {
    const lookups = useLookupsStore();
    const pin = { entityId: "input_text.pin", unit: null, deviceClass: null };
    lookups.entities = [{ ...pin, state: "Hallo" } as EntityOption];

    lookups.applyStates([{ ...pin, state: "", isStateHidden: true }]);
    expect(lookups.entities[0]).toMatchObject({ state: "", isStateHidden: true });

    lookups.applyStates([{ ...pin, state: "Hallo" }]);
    expect(lookups.entities[0]?.state).toBe("Hallo");
    expect(lookups.entities[0]?.isStateHidden).toBeUndefined();
  });
});

describe("lookupsStore: one source for names (finding 10)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchEntities).mockReset();
  });

  const script = (name: string): EntityOption =>
    ({
      entityId: "script.licht_dunkel_2",
      name,
      shortName: name,
      domain: "script",
    }) as EntityOption;

  it("takes the name of a renamed entry from the list without reading HA again", async () => {
    vi.mocked(fetchEntities).mockResolvedValue([script("Licht dunkel (Kopie)")]);
    const entriesStore = useEntriesStore();
    entriesStore.entries = [
      { entityId: "script.licht_dunkel_2", name: "Licht dunkel (Kopie)" } as Entry,
    ];
    const lookups = useLookupsStore();
    await lookups.loadEntities();

    // Renamed in "Eigenschaften": the list has the new name at once
    entriesStore.entries = [{ entityId: "script.licht_dunkel_2", name: "Licht hell" } as Entry];
    await nextTick();

    expect(lookups.entityNames["script.licht_dunkel_2"]).toBe("Licht hell");
    expect(lookups.entities[0]?.shortName).toBe("Licht hell");
    // The open flow names it so too, over the names it brought from the backend
    expect(lookups.entryNames["script.licht_dunkel_2"]).toBe("Licht hell");
    expect(fetchEntities).toHaveBeenCalledTimes(1);
  });

  it("keeps the list's name when HA's answer comes in later", async () => {
    vi.mocked(fetchEntities).mockResolvedValue([script("Licht dunkel (Kopie)")]);
    useEntriesStore().entries = [
      { entityId: "script.licht_dunkel_2", name: "Licht hell" } as Entry,
    ];
    const lookups = useLookupsStore();

    await lookups.loadEntities(true);

    expect(lookups.entityNames["script.licht_dunkel_2"]).toBe("Licht hell");
  });

  it("names an entry by the list before the entity list is loaded (Fund 104)", () => {
    useEntriesStore().entries = [{ entityId: "script.flur_kopie", name: "Eingang aus" } as Entry];

    expect(useLookupsStore().entityNames["script.flur_kopie"]).toBe("Eingang aus");
  });

  it("names a script with an entity ID of its own by the action that calls it (Fund 104)", async () => {
    vi.mocked(fetchEntities).mockResolvedValue([
      { ...script("Flur aus (Kopie)"), entityId: "script.eingang", scriptKey: "flur_kopie" },
    ]);
    useEntriesStore().entries = [{ entityId: "script.eingang", name: "Eingang aus" } as Entry];
    const lookups = useLookupsStore();

    await lookups.loadEntities();

    expect(lookups.entityNames["script.flur_kopie"]).toBe("Eingang aus");
  });
});

describe("lookupsStore.knownEntities", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchEntities).mockReset();
  });

  it("is null until the entity list is loaded, so nothing is called unknown too early", () => {
    const lookups = useLookupsStore();
    useEntriesStore().entries = [{ entityId: "automation.flur" } as Entry];

    expect(lookups.knownEntities).toBeNull();
  });

  it("holds the entities, the entries and their domains once the list is there", async () => {
    vi.mocked(fetchEntities).mockResolvedValue([option("light.kitchen"), option("sensor.lux")]);
    useEntriesStore().entries = [{ entityId: "automation.flur" } as Entry];
    const lookups = useLookupsStore();

    await lookups.loadEntities();

    const known = lookups.knownEntities;
    expect([...(known?.ids ?? [])].sort()).toEqual([
      "automation.flur",
      "light.kitchen",
      "sensor.lux",
    ]);
    expect([...(known?.domains ?? [])].sort()).toEqual(["automation", "light", "sensor"]);
  });

  it("follows a new entry in the list", async () => {
    vi.mocked(fetchEntities).mockResolvedValue([option("light.kitchen")]);
    const entriesStore = useEntriesStore();
    const lookups = useLookupsStore();
    await lookups.loadEntities();

    entriesStore.entries = [{ entityId: "script.neu" } as Entry];
    await nextTick();

    expect(lookups.knownEntities?.ids.has("script.neu")).toBe(true);
  });
});

describe("lookupsStore.doubleNameIds (0.17.3, same name twice)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchEntities).mockReset();
  });

  const named = (entityId: string, name: string, isDisabled = false): EntityOption =>
    ({
      entityId,
      name,
      shortName: name,
      domain: "sensor",
      state: "20",
      isDisabled,
    }) as EntityOption;

  it("names both active entities with one full name, and none with a name of its own", async () => {
    vi.mocked(fetchEntities).mockResolvedValue([
      named("sensor.mitte_temperatur", "Thermostat Mitte Temperatur"),
      named("sensor.mitte_temperatur_2", "Thermostat Mitte Temperatur"),
      named("sensor.mitte_batterie", "Thermostat Mitte Batterie"),
    ]);
    const lookups = useLookupsStore();

    await lookups.loadEntities();

    expect([...lookups.doubleNameIds].sort()).toEqual([
      "sensor.mitte_temperatur",
      "sensor.mitte_temperatur_2",
    ]);
  });

  it("stays quiet when the other one is disabled in HA", async () => {
    vi.mocked(fetchEntities).mockResolvedValue([
      named("sensor.mitte_temperatur", "Thermostat Mitte Temperatur"),
      named("sensor.mitte_temperatur_2", "Thermostat Mitte Temperatur", true),
    ]);
    const lookups = useLookupsStore();

    await lookups.loadEntities();

    expect(lookups.doubleNameIds.size).toBe(0);
  });

  it("drops both once one of them is renamed", async () => {
    vi.mocked(fetchEntities)
      .mockResolvedValueOnce([named("sensor.a", "Temperatur"), named("sensor.b", "Temperatur")])
      .mockResolvedValueOnce([
        named("sensor.a", "Temperatur"),
        named("sensor.b", "Temperatur Bad"),
      ]);
    const lookups = useLookupsStore();
    await lookups.loadEntities();
    expect(lookups.doubleNameIds.size).toBe(2);

    await lookups.loadEntities(true);

    expect(lookups.doubleNameIds.size).toBe(0);
  });

  it("counts two entries with one name by the name the list has", async () => {
    vi.mocked(fetchEntities).mockResolvedValue([
      named("script.licht", "Licht"),
      named("script.licht_2", "Licht (Kopie)"),
    ]);
    const entriesStore = useEntriesStore();
    entriesStore.entries = [
      { entityId: "script.licht", name: "Licht" } as Entry,
      { entityId: "script.licht_2", name: "Licht (Kopie)" } as Entry,
    ];
    const lookups = useLookupsStore();
    await lookups.loadEntities();
    expect(lookups.doubleNameIds.size).toBe(0);

    // Renamed in the list to the name the other one has: no load from HA, both get their ID
    entriesStore.entries = [
      { entityId: "script.licht", name: "Licht" } as Entry,
      { entityId: "script.licht_2", name: "Licht" } as Entry,
    ];
    await nextTick();

    expect([...lookups.doubleNameIds].sort()).toEqual(["script.licht", "script.licht_2"]);
  });

  it("is not computed again for a new value of an entity, only for new names", async () => {
    vi.mocked(fetchEntities).mockResolvedValue([
      named("sensor.a", "Temperatur"),
      named("sensor.b", "Temperatur"),
    ]);
    const lookups = useLookupsStore();
    await lookups.loadEntities();
    const before = lookups.doubleNameIds;

    lookups.applyStates([{ entityId: "sensor.a", state: "22", unit: "°C", deviceClass: null }]);

    expect(lookups.entities[0]?.state).toBe("22");
    // The same set, not an equal one: nothing that reads it draws again
    expect(lookups.doubleNameIds).toBe(before);
  });
});

describe("lookupsStore: a group signal nobody read (0.17.3)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchEntities).mockReset();
    vi.mocked(fetchEntities).mockResolvedValue([option("binary_sensor.group")]);
  });

  it("is made up for once, and not at all without a signal", async () => {
    const lookups = useLookupsStore();

    await lookups.catchUpGroups();
    expect(fetchEntities).not.toHaveBeenCalled();

    lookups.missGroups();
    lookups.missGroups();
    await lookups.catchUpGroups();
    await lookups.catchUpGroups();
    expect(fetchEntities).toHaveBeenCalledTimes(1);
    expect(idsOf(lookups.entities)).toEqual(["binary_sensor.group"]);
  });

  it("is settled by any fresh read that started after it", async () => {
    const lookups = useLookupsStore();
    lookups.missGroups();

    // The entity list was opened meanwhile, for example
    await lookups.loadEntities(true);
    await lookups.catchUpGroups();

    expect(fetchEntities).toHaveBeenCalledTimes(1);
  });

  it("reads once more when it came while a read was on its way: that answer may be the old one", async () => {
    const first = later<EntityOption[]>();
    vi.mocked(fetchEntities).mockReturnValueOnce(first.promise);
    const lookups = useLookupsStore();
    const running = lookups.loadEntities(true);

    lookups.missGroups();
    first.arrive([option("binary_sensor.old")]);
    await running;

    // The read on its way ran again by itself, so the one who waits for it has the new list
    expect(fetchEntities).toHaveBeenCalledTimes(2);
    expect(idsOf(lookups.entities)).toEqual(["binary_sensor.group"]);

    await lookups.catchUpGroups();
    expect(fetchEntities).toHaveBeenCalledTimes(2);
  });

  it("stays owed when the read that should settle it fails", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(fetchEntities).mockRejectedValueOnce(new Error("HA is not there"));
    const lookups = useLookupsStore();
    lookups.missGroups();

    await lookups.catchUpGroups();
    expect(fetchEntities).toHaveBeenCalledTimes(1);

    // The next one who asks reads again, and this time it settles it
    await lookups.catchUpGroups();
    expect(fetchEntities).toHaveBeenCalledTimes(2);
    expect(idsOf(lookups.entities)).toEqual(["binary_sensor.group"]);

    await lookups.catchUpGroups();
    expect(fetchEntities).toHaveBeenCalledTimes(2);
    logged.mockRestore();
  });

  it("waits for the read, so who asks works with the new list", async () => {
    const answer = later<EntityOption[]>();
    vi.mocked(fetchEntities).mockReturnValueOnce(answer.promise);
    const lookups = useLookupsStore();
    lookups.missGroups();
    let isDone = false;

    const caughtUp = lookups.catchUpGroups().then(() => (isDone = true));
    await nextTick();
    expect(isDone).toBe(false);
    answer.arrive([option("binary_sensor.new")]);
    await caughtUp;

    expect(idsOf(lookups.entities)).toEqual(["binary_sensor.new"]);
  });
});
