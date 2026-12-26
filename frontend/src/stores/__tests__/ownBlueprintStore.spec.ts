import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PLACE_MODE } from "@/core/blueprints/recipe/ownEdit";
import { inputRef } from "@/core/blueprints/import/tree";
import { adoptBlueprint, createOwnBlueprint, fetchDevices } from "@/services/blueprintsService";
import { ApiError } from "@/services/api";
import { fetchFlow } from "@/services/editorService";
import { useMessagesStore } from "@/stores/messagesStore";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";
import { useToastStore } from "@/stores/toastStore";
import { ownChanges } from "@/utils/blueprints/ownChanges";
import type { FixedPlace } from "@/utils/blueprints/ownPlaces";
import type { Flow } from "@/types/editor";

vi.mock("@/services/editorService", () => ({ fetchFlow: vi.fn<() => Promise<Flow>>() }));
vi.mock("@/services/blueprintsService", async (original) => ({
  ...(await original<typeof import("@/services/blueprintsService")>()),
  createOwnBlueprint: vi.fn<() => Promise<unknown>>(),
  saveOwnBlueprint: vi.fn<() => Promise<unknown>>(),
  adoptBlueprint: vi.fn<() => Promise<unknown>>(),
  fetchDevices: vi.fn<() => Promise<unknown>>(() => Promise.resolve([])),
}));
// The list is reloaded after saving; here only the draft is under test
const blueprintsLoad = vi.hoisted(() => vi.fn<() => Promise<void>>(() => Promise.resolve()));
vi.mock("@/stores/blueprintsStore", () => ({
  useBlueprintsStore: () => ({
    load: blueprintsLoad,
    read: () => Promise.resolve(),
    readOf: () => null,
  }),
}));

/** A plain automation: motion turns on a light, two minutes later off. */
const terrace = (): Flow => ({
  entityId: "automation.terrace",
  kind: "automation",
  isEditable: true,
  entityNames: { "binary_sensor.terrace_motion": "Terrace motion", "light.terrace": "Terrace" },
  config: {
    id: "1",
    alias: "Terrace light",
    triggers: [{ trigger: "state", entity_id: "binary_sensor.terrace_motion", to: "on" }],
    actions: [
      { action: "light.turn_on", target: { entity_id: "light.terrace" } },
      { delay: "00:02:00" },
      { action: "light.turn_off", target: { entity_id: "light.terrace" } },
    ],
  },
});

const delayPlace = (): FixedPlace => ({
  path: "actions.1.delay",
  blockId: "actions.1",
  title: "Nachlauf",
  text: "2 min",
  icon: "mdi-timer-outline",
  edit: { path: ["actions", 1, "delay"], title: "Nachlauf", editor: { type: "duration" } } as never,
  selector: { kind: "duration", options: {} },
});

async function started() {
  const own = useOwnBlueprintStore();
  vi.mocked(fetchFlow).mockResolvedValueOnce(terrace());
  await own.startFromEntry("automation.terrace");
  if (!own.fresh) throw new Error("no draft");
  return { own, draft: own.fresh };
}

describe("ownBlueprintStore", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  it("makes things required and keeps everything else fixed", async () => {
    const { draft } = await started();

    expect(draft.recipe.ingredients.map((item) => [item.name, item.role])).toEqual([
      ["Terrace motion", "required"],
      ["Terrace", "required"],
    ]);
    expect((draft.recipe.flow.actions as unknown[])[1]).toEqual({ delay: "00:02:00" });
    expect(draft.from).toEqual({
      entityId: "automation.terrace",
      name: "Terrace light",
      domain: "automation",
    });
  });

  it("names device ingredients by the device, a shared name with (Gerät) (demo finding 5)", async () => {
    const own = useOwnBlueprintStore();
    vi.mocked(fetchFlow).mockResolvedValueOnce({
      ...terrace(),
      entityNames: { "light.floor_lamp": "Floor lamp" },
      deviceNames: { dev_ceiling: "Ceiling light", dev_floor: "Floor lamp" },
      config: {
        id: "2",
        alias: "Floor lamp follows the ceiling light",
        // Device and entity of the same name at different places (next to each other the device
        // stays fixed, Demo-Fund 1)
        triggers: [
          { trigger: "device", device_id: "dev_ceiling", domain: "light", type: "x" },
          { trigger: "device", device_id: "dev_floor", domain: "light", type: "x" },
        ],
        conditions: [{ condition: "state", entity_id: "light.floor_lamp", state: "off" }],
        actions: [],
      },
    });

    await own.startFromEntry("automation.floor");

    expect(own.fresh?.recipe.ingredients.map((item) => item.name)).toEqual([
      "Ceiling light",
      "Floor lamp (Gerät)",
      "Floor lamp",
    ]);
  });

  it("tells devices of the same name apart by their area (question b)", async () => {
    const own = useOwnBlueprintStore();
    const device = (deviceId: string, areaName: string) => ({
      deviceId,
      name: "Lamp",
      manufacturer: null,
      model: null,
      modelId: null,
      integrations: [],
      areaId: null,
      areaName,
    });
    vi.mocked(fetchDevices).mockResolvedValueOnce([
      device("dev_a", "Flur"),
      device("dev_b", "Küche"),
    ]);
    vi.mocked(fetchFlow).mockResolvedValueOnce({
      ...terrace(),
      deviceNames: { dev_a: "Lamp", dev_b: "Lamp" },
      config: {
        id: "4",
        alias: "Two lamps",
        triggers: [
          { trigger: "device", device_id: "dev_a", domain: "light", type: "x" },
          { trigger: "device", device_id: "dev_b", domain: "light", type: "x" },
        ],
        actions: [],
      },
    });

    await own.startFromEntry("automation.lamps");

    expect(own.fresh?.recipe.ingredients.map((item) => item.name)).toEqual([
      "Lamp (Gerät, Flur)",
      "Lamp (Gerät, Küche)",
    ]);
  });

  it("keeps a device fixed whose block names the entity by registry ID (Geräte-Falle)", async () => {
    const own = useOwnBlueprintStore();
    const registryId = "1e4ea60065a394995ba50a725468864e";
    vi.mocked(fetchFlow).mockResolvedValueOnce({
      ...terrace(),
      deviceNames: { dev_floor: "Floor lamp" },
      config: {
        id: "3",
        alias: "Floor lamp on",
        triggers: [{ trigger: "event", event_type: "x" }],
        actions: [
          { device_id: "dev_floor", domain: "light", entity_id: registryId, type: "turn_on" },
        ],
      },
    });

    await own.startFromEntry("automation.floor");

    expect(own.fresh?.recipe.ingredients).toEqual([]);
    expect(own.fresh?.recipe.flow.actions).toEqual([
      { device_id: "dev_floor", domain: "light", entity_id: registryId, type: "turn_on" },
    ]);
  });

  it("refuses an automation made from a blueprint, and says so", async () => {
    const own = useOwnBlueprintStore();
    vi.mocked(fetchFlow).mockResolvedValueOnce({ ...terrace(), blueprint: "demo/x.yaml" });

    await own.startFromEntry("automation.terrace");

    expect(own.fresh).toBeNull();
    expect(useToastStore().toasts.at(-1)?.tone).toBe("error");
  });

  // Fund 113: on a real HA the toast read "automation.terrace gibt es in Home Assistant nicht mehr."
  it("says in the app's own words that the flow is gone, never by its entity ID", async () => {
    const own = useOwnBlueprintStore();
    useMessagesStore().catalog = { FLOW_GONE: "{entityId} gibt es in Home Assistant nicht mehr." };
    const gone = new ApiError("FLOW_GONE", 404, { params: { entityId: "automation.terrace" } });
    vi.mocked(fetchFlow).mockRejectedValueOnce(gone);

    await own.startFromEntry("automation.terrace");

    expect(own.fresh).toBeNull();
    expect(useToastStore().toasts.at(-1)).toMatchObject({
      text: "Diesen Eintrag gibt es in Home Assistant nicht mehr.",
      tone: "error",
    });
  });

  it("keeps the backend's reason for every other failure", async () => {
    const own = useOwnBlueprintStore();
    useMessagesStore().catalog = { HA_UNREACHABLE: "Home Assistant ist nicht erreichbar." };
    vi.mocked(fetchFlow).mockRejectedValueOnce(new ApiError("HA_UNREACHABLE", 503));

    await own.startFromEntry("automation.terrace");

    expect(useToastStore().toasts.at(-1)?.text).toBe("Home Assistant ist nicht erreichbar.");
  });

  it("opens a fixed value as optional and brings back the same one after fixing it again", async () => {
    const { own, draft } = await started();

    const key = own.setMode(draft, { fixed: delayPlace() }, PLACE_MODE.optional);
    expect(key).toBeTruthy();
    const opened = draft.recipe.ingredients.find((item) => item.key === key);
    expect(opened).toMatchObject({ name: "Nachlauf", role: "optional", default: "00:02:00" });
    expect((draft.recipe.flow.actions as unknown[])[1]).toEqual({ delay: inputRef(key ?? "") });

    own.editWords(draft, { key: key ?? "", name: "Nachlaufzeit" });
    own.setMode(draft, { key: key ?? "" }, PLACE_MODE.fixed);
    expect(draft.recipe.ingredients.some((item) => item.key === key)).toBe(false);
    expect((draft.recipe.flow.actions as unknown[])[1]).toEqual({ delay: "00:02:00" });

    const again = own.setMode(draft, { fixed: delayPlace() }, PLACE_MODE.required);
    expect(again).toBe(key);
    expect(draft.recipe.ingredients.find((item) => item.key === key)).toMatchObject({
      name: "Nachlaufzeit",
      role: "required",
    });
  });

  it("drops an ingredient with its last step and names both in the changes", async () => {
    const { own, draft } = await started();
    own.setMode(draft, { fixed: delayPlace() }, PLACE_MODE.optional);
    draft.base = structuredClone(JSON.parse(JSON.stringify(draft.recipe)));

    const dropped = own.changeFlow(draft, { type: "remove", listPath: ["actions"], index: 1 });

    expect(dropped.map((item) => item.name)).toEqual(["Nachlauf"]);
    expect(ownChanges(draft)).toEqual([
      { kind: "gone", name: "Nachlauf" },
      { kind: "step", op: "removed" },
    ]);
    expect(own.isDirty(draft)).toBe(true);
  });

  it("names changes of the card Identität first and saves the source in its https form", async () => {
    const { own, draft } = await started();
    draft.base = structuredClone(JSON.parse(JSON.stringify(draft.recipe)));

    own.editIdentity(draft, "author", "Anna");
    own.editIdentity(draft, "sourceUrl", "https://anna:pw@example.org/door.yaml?token=1#x");

    expect(ownChanges(draft)).toEqual([
      { kind: "identity", field: "author" },
      { kind: "identity", field: "sourceUrl" },
    ]);
    vi.mocked(createOwnBlueprint).mockResolvedValueOnce({
      domain: "automation",
      path: "homeace/x.yaml",
    } as never);
    await own.save(draft);
    expect(vi.mocked(createOwnBlueprint).mock.lastCall?.[0].recipe).toMatchObject({
      author: "Anna",
      sourceUrl: "https://example.org/door.yaml",
    });
  });

  it("saves a new one, then switches the automation over with the values it had", async () => {
    const { own, draft } = await started();
    draft.recipe.name = "Light on motion";
    vi.mocked(createOwnBlueprint).mockResolvedValueOnce({
      domain: "automation",
      path: "homeace/light_on_motion.yaml",
    } as never);
    vi.mocked(adoptBlueprint).mockResolvedValueOnce({ warnings: [], isSame: true });

    await own.save(draft);
    // The automation it was made from goes along: only that one may be switched over later
    expect(vi.mocked(createOwnBlueprint)).toHaveBeenCalledWith(
      expect.objectContaining({ recipe: draft.recipe, fromEntityId: "automation.terrace" }),
    );
    expect(own.fresh?.savedAs).toEqual({
      domain: "automation",
      path: "homeace/light_on_motion.yaml",
    });
    await own.adopt({ allowDifferent: false });

    const [motionKey, lightKey] = draft.recipe.ingredients.map((item) => item.key);
    expect(vi.mocked(adoptBlueprint)).toHaveBeenCalledWith({
      entityId: "automation.terrace",
      target: { domain: "automation", path: "homeace/light_on_motion.yaml" },
      values: {
        [motionKey ?? ""]: "binary_sensor.terrace_motion",
        [lightKey ?? ""]: "light.terrace",
      },
      allowDifferent: false,
    });
    expect(own.fresh?.isAdopted).toBe(true);
  });

  it("a new one counts as saved only once the list is read: „Umstellen“ is never there and locked (Session 50)", async () => {
    const { own, draft } = await started();
    draft.recipe.name = "Light on motion";
    vi.mocked(createOwnBlueprint).mockResolvedValueOnce({
      domain: "automation",
      path: "homeace/light_on_motion.yaml",
    } as never);
    let listRead: () => void = () => undefined;
    blueprintsLoad.mockImplementationOnce(
      () =>
        new Promise<void>((done) => {
          listRead = done;
        }),
    );

    const saving = own.save(draft);
    await vi.waitFor(() => expect(blueprintsLoad).toHaveBeenCalled());
    // Still saving: the page keeps its save line, no button to switch over yet
    expect(own.isSaving).toBe(true);
    expect(own.fresh?.savedAs).toBeNull();

    listRead();
    await saving;
    expect(own.fresh?.savedAs).toEqual({
      domain: "automation",
      path: "homeace/light_on_motion.yaml",
    });
    expect(own.isSaving).toBe(false);
  });
});
