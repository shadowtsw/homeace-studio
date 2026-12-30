import { Logger } from "@nestjs/common";

import { HaRestError } from "../ha/ha-rest.service";
import { HA_COMMAND } from "../ha/ha.constants";
import { HaUnreachableError } from "../ha/ha-unreachable.error";
import type { GroupHelpersService } from "../helpers/groups/group-helpers.service";
import type { VersionsService } from "src/versions/versions.service";
import { noVersions, setupRename } from "./rename-home.stub";

const setup = setupRename;

describe("RenameService", () => {
  it("lists the flows that name an entity, with their count", async () => {
    const references = await setup().service.references("input_number.terrace_brightness");

    expect(references).toEqual([
      expect.objectContaining({
        entityId: "script.terrace_evening_mood",
        count: 1,
        isEditable: true,
      }),
    ]);
  });

  it("renames the entity, its references and its extras", async () => {
    const { service, editor, overlay } = setup();

    const result = await service.rename({
      entityId: "input_number.terrace_brightness",
      newEntityId: "input_number.patio_brightness",
      withReferences: true,
    });

    expect(result.entityId).toBe("input_number.patio_brightness");
    expect(result.updated.map((item) => item.entityId)).toEqual(["script.terrace_evening_mood"]);
    const script = await editor.loadConfig({
      kind: "script",
      entityId: "script.terrace_evening_mood",
    });
    expect(JSON.stringify(script)).toContain("input_number.patio_brightness");
    expect(JSON.stringify(script)).not.toContain("input_number.terrace_brightness");

    const extras = await overlay.read();
    expect(extras.favorites).toEqual(["input_number.patio_brightness"]);
    expect(extras.notes).toEqual({ "input_number.patio_brightness": "Evening only" });
  });

  // Fund 116, measured on HA 2026.12.3: a disabled automation from a package was missing in the
  // dialog and in the result without a word. HomeAce cannot read it, and says that before the click
  it("lists a disabled flow it could not read as not read, and leaves it out of the result", async () => {
    const { service } = setup(undefined, [
      {
        entityId: "automation.s154_pack",
        name: "S154 Pack",
        state: "unavailable",
        platform: "automation",
        uniqueId: "s154_pack",
        isDisabled: true,
      },
    ]);

    const references = await service.references("input_number.terrace_brightness");
    const result = await service.rename({
      entityId: "input_number.terrace_brightness",
      newEntityId: "input_number.patio_brightness",
      withReferences: true,
    });

    expect(references.find((item) => item.entityId === "automation.s154_pack")).toEqual({
      entityId: "automation.s154_pack",
      name: "S154 Pack",
      kind: "automation",
      count: 0,
      isEditable: false,
      isUnread: true,
    });
    expect(result.updated.map((item) => item.entityId)).toEqual(["script.terrace_evening_mood"]);
    expect(result.skipped).toEqual([]);
  });

  // The dialog says such flows in one line with the reason, like the tab "Abhängigkeiten": a read
  // that failed must not be called "outside automations.yaml" there either
  it("tells a flow whose file HA did not hand out this time apart from one in no file", async () => {
    const { service, editor, ha } = setup();
    await ha.call({
      type: HA_COMMAND.entityRegistryUpdate,
      payload: { entity_id: "script.terrace_evening_mood", disabled_by: "user" },
    });
    jest.spyOn(editor, "loadStoredConfig").mockRejectedValue(new HaRestError(500, "Server error"));
    const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

    const references = await service.references("input_number.terrace_brightness");
    warn.mockRestore();

    expect(references).toEqual([
      expect.objectContaining({
        entityId: "script.terrace_evening_mood",
        count: 0,
        isEditable: false,
        isUnread: true,
        isFailed: true,
      }),
    ]);
  });

  it("keeps the rewritten flows as HomeAce versions, not as changes from outside", async () => {
    const recordSaved = jest.fn(() => Promise.resolve());
    const { service } = setup({ ...noVersions, recordSaved } as unknown as VersionsService);

    await service.rename({
      entityId: "input_number.terrace_brightness",
      newEntityId: "input_number.patio_brightness",
      withReferences: true,
    });

    expect(recordSaved).toHaveBeenCalledWith({ entityId: "script.terrace_evening_mood" });
  });

  // 0.17.3, Session 154 (Frage 11 of Session 149): a rename right after a save joined that save's
  // version, so the state before the rename had no version of its own to go back to
  it("keeps the state before as its own version before it writes a flow", async () => {
    const steps: string[] = [];
    const versions = {
      ...noVersions,
      recordSaved: jest.fn(() => Promise.resolve(void steps.push("recordSaved"))),
      keepCurrent: jest.fn(() => Promise.resolve(Boolean(steps.push("keepCurrent")))),
      closeOpen: jest.fn(() => Promise.resolve(void steps.push("closeOpen"))),
    } as unknown as VersionsService;
    const { service, editor } = setup(versions);
    const save = editor.saveConfig.bind(editor);
    jest.spyOn(editor, "saveConfig").mockImplementation((options) => {
      steps.push("saveConfig");
      return save(options);
    });

    await service.rename({
      entityId: "input_number.terrace_brightness",
      newEntityId: "input_number.patio_brightness",
      withReferences: true,
    });

    expect(steps).toEqual(["keepCurrent", "closeOpen", "saveConfig", "recordSaved"]);
    expect(steps.filter((step) => step === "closeOpen")).toHaveLength(1);
  });

  it("takes no version of a flow it does not write", async () => {
    const recordSaved = jest.fn(() => Promise.resolve());
    const keepCurrent = jest.fn(() => Promise.resolve(true));
    const closeOpen = jest.fn(() => Promise.resolve());
    const versions = {
      ...noVersions,
      recordSaved,
      keepCurrent,
      closeOpen,
    } as unknown as VersionsService;
    const { service } = setup(versions);

    await service.rename({
      entityId: "input_number.terrace_brightness",
      newEntityId: "input_number.patio_brightness",
      withReferences: false,
    });

    expect(recordSaved).not.toHaveBeenCalled();
    expect(keepCurrent).not.toHaveBeenCalled();
    expect(closeOpen).not.toHaveBeenCalled();
  });

  // Fund 111, seen on HA 2026.12.3: renaming a helper left a disabled flow on the old ID, with
  // `updated: []`, `skipped: []` and no word about it
  describe("with a flow disabled in HA that names the entity", () => {
    const SCRIPT = "script.terrace_evening_mood";
    const rename = {
      entityId: "input_number.terrace_brightness",
      newEntityId: "input_number.patio_brightness",
      withReferences: true,
    };

    async function setupDisabled(versions: VersionsService = noVersions) {
      const made = setup(versions);
      await made.ha.call({
        type: HA_COMMAND.entityRegistryUpdate,
        payload: { entity_id: SCRIPT, disabled_by: "user" },
      });
      // The fake HA never sets up a disabled flow and so does not hand it out, like the real one
      const file = () =>
        made.editor.loadStoredConfig({ kind: "script", key: "terrace_evening_mood" });
      return { ...made, file };
    }

    it("lists it among the references, editable", async () => {
      const { service } = await setupDisabled();

      expect(await service.references(rename.entityId)).toEqual([
        expect.objectContaining({ entityId: SCRIPT, count: 1, isEditable: true }),
      ]);
    });

    it("writes the new ID into its file, through its write lock, and keeps a version", async () => {
      const recordSaved = jest.fn(() => Promise.resolve());
      const { service, file, flowWrites } = await setupDisabled({
        ...noVersions,
        recordSaved,
      } as unknown as VersionsService);
      const locked: string[] = [];
      flowWrites.use((entityId, task) => {
        locked.push(entityId);
        return task();
      });

      const result = await service.rename(rename);

      expect(result.updated.map((item) => item.entityId)).toEqual([SCRIPT]);
      expect(result.skipped).toEqual([]);
      expect(JSON.stringify(await file())).toContain(rename.newEntityId);
      expect(JSON.stringify(await file())).not.toContain(rename.entityId);
      expect(locked).toEqual([SCRIPT]);
      expect(recordSaved).toHaveBeenCalledWith({ entityId: SCRIPT });
    });

    it("leaves its file alone and names it as skipped when the references stay", async () => {
      const { service, file } = await setupDisabled();

      const result = await service.rename({ ...rename, withReferences: false });

      expect(result.updated).toEqual([]);
      expect(result.skipped.map((item) => item.entityId)).toEqual([SCRIPT]);
      expect(JSON.stringify(await file())).toContain(rename.entityId);
    });
  });

  describe("with a flow that names itself (0.17.3, Session 149 Punkt 9)", () => {
    const SELF = "script.terrace_evening_mood";
    const KEY = "terrace_evening_mood";
    const NEW = "script.terrace_evening";

    /** The script switches itself on again: `script.turn_on` with itself as the target. */
    async function selfCalling() {
      const made = setup();
      const file = () => made.editor.loadStoredConfig({ kind: "script", key: KEY });
      const stored = (await file()) ?? {};
      const again = { action: "script.turn_on", target: { entity_id: SELF } };
      const sequence = [...(stored.sequence as unknown[]), again];
      await made.editor.saveConfig({ kind: "script", key: KEY, config: { ...stored, sequence } });
      return { ...made, file };
    }

    it("lists itself among the references", async () => {
      const { service } = await selfCalling();

      expect(await service.references(SELF)).toEqual([
        expect.objectContaining({ entityId: SELF, count: 1, isEditable: true }),
      ]);
    });

    it("writes the new ID into its own flow, which has the new ID by then", async () => {
      const { service, file } = await selfCalling();

      const result = await service.rename({
        entityId: SELF,
        newEntityId: NEW,
        withReferences: true,
      });

      expect(result.updated).toEqual([expect.objectContaining({ entityId: NEW, count: 1 })]);
      expect(result.skipped).toEqual([]);
      const text = JSON.stringify(await file());
      expect(text).toContain(`"entity_id":"${NEW}"`);
      expect(text).not.toContain(SELF);
    });

    it("leaves its own flow alone when the references stay, and names it by the new ID", async () => {
      const { service, file } = await selfCalling();

      const result = await service.rename({
        entityId: SELF,
        newEntityId: NEW,
        withReferences: false,
      });

      expect(result.updated).toEqual([]);
      expect(result.skipped).toEqual([expect.objectContaining({ entityId: NEW, count: 1 })]);
      expect(JSON.stringify(await file())).toContain(`"entity_id":"${SELF}"`);
    });

    it("does the same for one that is disabled in HA", async () => {
      const { service, file, ha } = await selfCalling();
      await ha.call({
        type: HA_COMMAND.entityRegistryUpdate,
        payload: { entity_id: SELF, disabled_by: "user" },
      });

      const result = await service.rename({
        entityId: SELF,
        newEntityId: NEW,
        withReferences: true,
      });

      expect(result.updated).toEqual([expect.objectContaining({ entityId: NEW, count: 1 })]);
      expect(JSON.stringify(await file())).toContain(`"entity_id":"${NEW}"`);
    });

    it("replaces nothing twice: a service call by the script's key stays", async () => {
      const { service, file, editor } = await selfCalling();
      const stored = (await file()) ?? {};
      const byKey = { action: `script.${KEY}` };
      const sequence = [...(stored.sequence as unknown[]), byKey];
      await editor.saveConfig({ kind: "script", key: KEY, config: { ...stored, sequence } });

      await service.rename({ entityId: SELF, newEntityId: NEW, withReferences: true });

      const saved = (await file()) as { sequence: unknown[] };
      expect(saved.sequence.at(-1)).toEqual(byKey);
      expect(saved.sequence.at(-2)).toEqual({
        action: "script.turn_on",
        target: { entity_id: NEW },
      });
    });
  });

  it("names a flow whose file it could not write as skipped, never silent, and takes no version", async () => {
    const recordSaved = jest.fn(() => Promise.resolve());
    const keepCurrent = jest.fn(() => Promise.resolve(true));
    const versions = { ...noVersions, recordSaved, keepCurrent } as unknown as VersionsService;
    const { service, editor } = setup(versions);
    jest.spyOn(editor, "saveConfig").mockRejectedValue(new HaRestError(400, "Message malformed"));

    const result = await service.rename({
      entityId: "input_number.terrace_brightness",
      newEntityId: "input_number.patio_brightness",
      withReferences: true,
    });

    expect(result.entityId).toBe("input_number.patio_brightness");
    expect(result.updated).toEqual([]);
    expect(result.skipped).toEqual([
      expect.objectContaining({ entityId: "script.terrace_evening_mood", reason: "failed" }),
    ]);
    // Only the state before the try (it adds nothing when the newest version holds it already),
    // and no save of HomeAce: its grace would hide the next change from outside (Session 217)
    expect(keepCurrent).toHaveBeenCalledTimes(1);
    expect(recordSaved).not.toHaveBeenCalled();
  });

  // Before 0.17.3 (Session 154, H1) the rename ended with 503 here: the registry had the new ID by
  // then, and nobody learned which flows still named the old one
  it("answers with what is done when HA drops while the references are written", async () => {
    const { service, editor } = setup();
    const gone = new HaUnreachableError("Home Assistant hung up");
    jest.spyOn(editor, "saveConfig").mockRejectedValue(gone);

    const result = await service.rename({
      entityId: "input_number.terrace_brightness",
      newEntityId: "input_number.patio_brightness",
      withReferences: true,
    });

    expect(result.entityId).toBe("input_number.patio_brightness");
    expect(result.updated).toEqual([]);
    expect(result.skipped).toEqual([
      expect.objectContaining({ entityId: "script.terrace_evening_mood", reason: "unreachable" }),
    ]);
  });

  it("keeps the old references when asked to", async () => {
    const { service, editor } = setup();

    const result = await service.rename({
      entityId: "script.all_off",
      newEntityId: "script.everything_off",
      withReferences: false,
    });

    expect(result.updated).toEqual([]);
    expect(result.skipped).toEqual([
      expect.objectContaining({ entityId: "script.good_night", reason: "unticked" }),
    ]);
    expect(
      JSON.stringify(await editor.loadConfig({ kind: "script", entityId: "script.good_night" })),
    ).toContain("script.all_off");
  });

  it("names the groups the entity is in, to be adjusted by hand", async () => {
    const members = ["input_number.terrace_brightness", "sensor.power"];
    const group = {
      name: "Sum",
      state: "7",
      platform: "group",
      attributes: { entity_id: members },
    };
    const { service } = setup(noVersions, [
      { ...group, entityId: "sensor.sum", configEntryId: "demo_group_sum" },
      { ...group, entityId: "sensor.sum_yaml", name: "Sum from YAML", isStateOnly: true },
    ]);

    const result = await service.rename({
      entityId: "input_number.terrace_brightness",
      newEntityId: "input_number.patio_brightness",
      withReferences: true,
    });

    const byHand = { kind: "group", count: 1, isEditable: false, reason: "manual" };
    expect(result.updated.map((item) => item.entityId)).toEqual(["script.terrace_evening_mood"]);
    expect(result.skipped).toEqual([
      { entityId: "sensor.sum", name: "Sum", ...byHand },
      { entityId: "sensor.sum_yaml", name: "Sum from YAML", ...byHand },
    ]);
  });

  // 0.18, Fund 201: HA does not follow a new ID in a formula, and nobody said so
  it("names the template helpers whose formula has the ID, to be adjusted by hand", async () => {
    const entryId = "01DEMOTEMPLATEBRIGHT000000";
    const { service } = setup(noVersions, [
      {
        entityId: "binary_sensor.terrace_dark",
        name: "Terrace dark",
        state: "off",
        platform: "template",
        uniqueId: entryId,
        configEntryId: entryId,
        templateOptions: { state: "{{ states('input_number.terrace_brightness') | float < 20 }}" },
      },
    ]);
    const byHand = {
      entityId: "binary_sensor.terrace_dark",
      name: "Terrace dark",
      kind: "template",
      count: 1,
      isEditable: false,
    };

    expect(await service.references("input_number.terrace_brightness")).toContainEqual(byHand);

    const result = await service.rename({
      entityId: "input_number.terrace_brightness",
      newEntityId: "input_number.patio_brightness",
      withReferences: true,
    });
    expect(result.skipped).toEqual([{ ...byHand, reason: "manual" }]);
  });

  it("writes the new ID into group helpers, and leaves those it cannot save to the user", async () => {
    const members = ["input_number.terrace_brightness", "sensor.power"];
    const group = { state: "7", platform: "group", attributes: { entity_id: members } };
    const renameMember = jest
      .fn<Promise<boolean>, [{ entityId: string; from: string; to: string }]>()
      .mockResolvedValueOnce(true)
      .mockRejectedValueOnce(new Error("refused"));
    const groupHelpers = {
      isGroupHelper: (entityId: string) => Promise.resolve(entityId !== "sensor.sum_yaml"),
      renameMember,
    } as unknown as GroupHelpersService;
    const { service } = setup(
      noVersions,
      [
        { ...group, entityId: "sensor.sum", name: "Sum", configEntryId: "demo_group_sum" },
        { ...group, entityId: "sensor.mean", name: "Mean", configEntryId: "demo_group_mean" },
        { ...group, entityId: "sensor.sum_yaml", name: "Sum from YAML", isStateOnly: true },
      ],
      groupHelpers,
    );

    const references = await service.references("input_number.terrace_brightness");
    expect(references.filter((item) => item.kind === "group")).toEqual([
      expect.objectContaining({ entityId: "sensor.mean", isEditable: true }),
      expect.objectContaining({ entityId: "sensor.sum", isEditable: true }),
      expect.objectContaining({ entityId: "sensor.sum_yaml", isEditable: false }),
    ]);

    const result = await service.rename({
      entityId: "input_number.terrace_brightness",
      newEntityId: "input_number.patio_brightness",
      withReferences: true,
    });

    expect(renameMember.mock.calls.map(([options]) => options)).toEqual([
      {
        entityId: "sensor.mean",
        from: "input_number.terrace_brightness",
        to: "input_number.patio_brightness",
      },
      {
        entityId: "sensor.sum",
        from: "input_number.terrace_brightness",
        to: "input_number.patio_brightness",
      },
    ]);
    expect(result.updated.map((item) => item.entityId)).toEqual([
      "sensor.mean",
      "script.terrace_evening_mood",
    ]);
    expect(result.skipped.map((item) => item.entityId)).toEqual(["sensor.sum", "sensor.sum_yaml"]);
  });

  // Fund 4 (d) of the counter-review of Session 154: a group helper HomeAce could not write because
  // HA was gone stood under "Home Assistant hat die Änderung dort abgelehnt"
  it("says HA was gone for a group helper, not that HA refused, and does not try the rest", async () => {
    const members = ["input_number.terrace_brightness", "sensor.power"];
    const group = { state: "7", platform: "group", attributes: { entity_id: members } };
    const renameMember = jest.fn().mockRejectedValue(new HaUnreachableError("HA hung up"));
    const groupHelpers = {
      isGroupHelper: () => Promise.resolve(true),
      renameMember,
    } as unknown as GroupHelpersService;
    const { service } = setup(
      noVersions,
      [{ ...group, entityId: "sensor.sum", name: "Sum", configEntryId: "demo_group_sum" }],
      groupHelpers,
    );

    const result = await service.rename({
      entityId: "input_number.terrace_brightness",
      newEntityId: "input_number.patio_brightness",
      withReferences: true,
    });

    expect(result.updated).toEqual([]);
    expect(result.skipped.map(({ entityId, reason }) => ({ entityId, reason }))).toEqual([
      { entityId: "sensor.sum", reason: "unreachable" },
      { entityId: "script.terrace_evening_mood", reason: "unreachable" },
    ]);
    expect(renameMember).toHaveBeenCalledTimes(1);
  });

  it("renames a light in the demo's group helper too", async () => {
    const { service } = setup(noVersions, [], "demo");

    const references = await service.references("light.terrace");
    expect(references).toContainEqual(
      expect.objectContaining({ entityId: "light.outdoor_lights", isEditable: true }),
    );

    const result = await service.rename({
      entityId: "light.terrace",
      newEntityId: "light.terrace_main",
      withReferences: true,
    });

    expect(result.updated.map((item) => item.entityId)).toContain("light.outdoor_lights");
    expect((await service.references("light.terrace_main")).map((item) => item.entityId)).toContain(
      "light.outdoor_lights",
    );
  });

  it("leaves group helpers alone when the references stay", async () => {
    const renameMember = jest.fn();
    const groupHelpers = {
      isGroupHelper: () => Promise.resolve(true),
      renameMember,
    } as unknown as GroupHelpersService;
    const group = { state: "7", platform: "group", configEntryId: "demo_group_sum" };
    const { service } = setup(
      noVersions,
      [
        {
          ...group,
          entityId: "sensor.sum",
          name: "Sum",
          attributes: { entity_id: ["input_number.terrace_brightness"] },
        },
      ],
      groupHelpers,
    );

    const result = await service.rename({
      entityId: "input_number.terrace_brightness",
      newEntityId: "input_number.patio_brightness",
      withReferences: false,
    });

    expect(renameMember).not.toHaveBeenCalled();
    expect(result.skipped.map((item) => item.entityId)).toContain("sensor.sum");
  });

  it("refuses an ID with which a group would contain itself, and only that", async () => {
    const group = { platform: "group", state: "on" };
    const { service } = setup(noVersions, [
      {
        ...group,
        entityId: "light.outside",
        name: "Outside",
        configEntryId: "demo_group_outside",
        attributes: { entity_id: ["light.terrace", "light.garden"] },
      },
    ]);

    await expect(
      service.rename({
        entityId: "light.outside",
        newEntityId: "light.garden_missing",
        withReferences: true,
      }),
    ).resolves.toMatchObject({ entityId: "light.garden_missing" });

    const circle = setup(noVersions, [
      {
        ...group,
        entityId: "light.outside",
        name: "Outside",
        configEntryId: "demo_group_outside",
        attributes: { entity_id: ["light.terrace", "light.all_outside"] },
      },
    ]).service;

    await expect(
      circle.rename({
        entityId: "light.outside",
        newEntityId: "light.all_outside",
        withReferences: true,
      }),
    ).rejects.toMatchObject({
      response: {
        message: "ENTRY_ID_CIRCLE",
        params: { entityId: "light.all_outside", name: "Outside" },
      },
    });
  });

  it("refuses a taken ID and another domain", async () => {
    const { service } = setup();

    await expect(
      service.rename({
        entityId: "input_number.terrace_brightness",
        newEntityId: "input_boolean.guest_mode",
        withReferences: true,
      }),
    ).rejects.toMatchObject({ response: { message: "ENTRY_ID_INVALID" } });
    await expect(
      service.rename({
        entityId: "script.all_off",
        newEntityId: "script.good_night",
        withReferences: true,
      }),
    ).rejects.toMatchObject({ response: { message: "ENTRY_ID_TAKEN" } });
  });

  it("has asked HA to change nothing when it refuses a new ID (the page relies on these three)", async () => {
    const { service, ha } = setup(noVersions, [
      {
        platform: "group",
        state: "on",
        entityId: "light.outside",
        name: "Outside",
        configEntryId: "demo_group_outside",
        attributes: { entity_id: ["light.terrace", "light.all_outside"] },
      },
    ]);
    const call = jest.spyOn(ha, "call");
    const refused = [
      { entityId: "script.all_off", newEntityId: "script.All Off", message: "ENTRY_ID_INVALID" },
      { entityId: "script.all_off", newEntityId: "script.good_night", message: "ENTRY_ID_TAKEN" },
      { entityId: "light.outside", newEntityId: "light.all_outside", message: "ENTRY_ID_CIRCLE" },
    ];

    for (const { message, ...ids } of refused) {
      await expect(service.rename({ ...ids, withReferences: true })).rejects.toMatchObject({
        response: { message },
      });
    }

    // The spy sees what the service asks HA: it read the home to check the new ID
    expect(call).toHaveBeenCalled();
    const changes = call.mock.calls.filter(
      ([command]) => command.type === HA_COMMAND.entityRegistryUpdate,
    );
    expect(changes).toEqual([]);
  });
});
