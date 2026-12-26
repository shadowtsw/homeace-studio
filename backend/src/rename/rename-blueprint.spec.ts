import { HA_COMMAND, HA_REST_PATH } from "../ha/ha.constants";
import { HaUnreachableError } from "../ha/ha-unreachable.error";
import { setupRename } from "./rename-home.stub";

const LAMP = "light.living_room_floor_lamp";
const NEW_LAMP = "light.sofa_lamp";
/** The demo's own blueprint that switches the floor lamp itself: no input takes the entity. */
const MOVIE_NIGHT = "homeace/movie_night.yaml";
const FIXED = "automation.s154_fixed";
const rename = { entityId: LAMP, newEntityId: NEW_LAMP, withReferences: true };

/** A blueprint that switches the lamp itself and one more entity the automation picks. */
const BOTH = "s154/both.yaml";
const BOTH_YAML = [
  "blueprint:",
  "  name: Both",
  "  domain: automation",
  "  input:",
  "    also:",
  "      name: Also",
  "      default: []",
  "      selector:",
  "        entity: {}",
  "triggers:",
  "  - trigger: event",
  "    event_type: s154_never",
  "actions:",
  "  - action: light.turn_on",
  "    target:",
  `      entity_id: ${LAMP}`,
  "  - action: light.turn_off",
  "    target:",
  "      entity_id: !input also",
].join("\n");
const MIXED = "automation.s154_mixed";

/** The demo home with an automation on "Movie night", and one on a blueprint that takes the lamp too. */
async function setup({ isDisabled = false } = {}) {
  const made = setupRename();
  const save = (id: string, alias: string, use: Record<string, unknown>) =>
    made.rest.post({
      path: `${HA_REST_PATH.automationConfig}${id}`,
      body: { id, alias, use_blueprint: use },
    });
  await save("s154_fixed", "S154 fixed", { path: MOVIE_NIGHT, input: {} });
  await made.ha.call({
    type: HA_COMMAND.blueprintSave,
    payload: { domain: "automation", path: BOTH, yaml: BOTH_YAML },
  });
  await save("s154_mixed", "S154 mixed", { path: BOTH, input: { also: LAMP } });
  if (isDisabled) {
    for (const entityId of [FIXED, MIXED]) {
      await made.ha.call({
        type: HA_COMMAND.entityRegistryUpdate,
        payload: { entity_id: entityId, disabled_by: "user" },
      });
    }
  }
  const file = (key: string) => made.editor.loadStoredConfig({ kind: "automation", key });
  return { ...made, file };
}

// Counter-review of Session 149, Fund 1 (seen on HA 2026.12.3 by Session 154): such a flow was
// listed with `isEditable: true`, answered under `updated`, and its file stayed as it was
describe.each([
  ["active", false],
  ["disabled in HA", true],
])("a flow whose blueprint file names the entity itself (%s)", (_, isDisabled) => {
  it("is listed as not editable, with the blueprint that names the ID", async () => {
    const { service } = await setup({ isDisabled });

    const references = await service.references(LAMP);

    expect(references.find((item) => item.entityId === FIXED)).toEqual({
      entityId: FIXED,
      name: "S154 fixed",
      kind: "automation",
      count: 1,
      isEditable: false,
      blueprint: { path: MOVIE_NIGHT, name: "Movie night", count: 1 },
    });
  });

  it("is not written and not called updated: it is skipped with the reason", async () => {
    const { service, editor, file } = await setup({ isDisabled });
    const before = JSON.stringify(await file("s154_fixed"));
    const saveConfig = jest.spyOn(editor, "saveConfig");

    const result = await service.rename(rename);

    expect(result.updated.map((item) => item.entityId)).not.toContain(FIXED);
    expect(result.skipped.find((item) => item.entityId === FIXED)).toEqual(
      expect.objectContaining({
        count: 1,
        isEditable: false,
        reason: "blueprint",
        blueprint: { path: MOVIE_NIGHT, name: "Movie night", count: 1 },
      }),
    );
    expect(saveConfig).not.toHaveBeenCalledWith(expect.objectContaining({ key: "s154_fixed" }));
    expect(JSON.stringify(await file("s154_fixed"))).toBe(before);
  });

  it("counts the places of its own values apart from those in the blueprint file", async () => {
    const { service, file } = await setup({ isDisabled });

    const listed = (await service.references(LAMP)).find((item) => item.entityId === MIXED);
    expect(listed).toEqual(
      expect.objectContaining({
        count: 1,
        isEditable: true,
        blueprint: { path: BOTH, name: "Both", count: 1 },
      }),
    );

    const result = await service.rename(rename);

    // What was written is said as updated with its one place, the place in the file as skipped
    expect(result.updated.find((item) => item.entityId === MIXED)).toEqual({
      entityId: MIXED,
      name: "S154 mixed",
      kind: "automation",
      count: 1,
      isEditable: true,
    });
    expect(result.skipped.filter((item) => item.entityId === MIXED)).toEqual([
      expect.objectContaining({ count: 1, isEditable: false, reason: "blueprint" }),
    ]);
    expect(await file("s154_mixed")).toMatchObject({
      use_blueprint: { path: BOTH, input: { also: NEW_LAMP } },
    });
  });
});

describe("what stays on the old ID is told with why", () => {
  it("unticked: the own values as unticked, the blueprint file's place as such", async () => {
    const { service } = await setup();

    const result = await service.rename({ ...rename, withReferences: false });

    expect(result.updated).toEqual([]);
    expect(
      result.skipped.filter((item) => item.entityId === MIXED).map((item) => item.reason),
    ).toEqual(["blueprint", "unticked"]);
    // A scene lists the lamp: HomeAce does not write it
    expect(result.skipped.filter((item) => item.kind === "scene")[0]).toEqual(
      expect.objectContaining({ reason: "manual" }),
    );
  });

  it("HA gone on the way: the first is told as not reached, the rest is not tried", async () => {
    const { service, editor } = await setup();
    // A second flow HomeAce could write
    await editor.saveConfig({
      kind: "script",
      key: "s154_lamp_on",
      config: {
        alias: "S154 lamp on",
        sequence: [{ action: "light.turn_on", target: { entity_id: LAMP } }],
      },
    });
    const saveConfig = jest
      .spyOn(editor, "saveConfig")
      .mockRejectedValue(new HaUnreachableError("Home Assistant hung up"));

    const result = await service.rename(rename);

    const unreached = result.skipped.filter((item) => item.reason === "unreachable");
    // Everything HomeAce would have written (the demo home has a flow of its own with the lamp)
    expect(unreached.map((item) => item.entityId)).toEqual(
      expect.arrayContaining([MIXED, "script.s154_lamp_on"]),
    );
    expect(result.updated).toEqual([]);
    expect(saveConfig).toHaveBeenCalledTimes(1);
    expect(result.entityId).toBe(NEW_LAMP);
  });
});
