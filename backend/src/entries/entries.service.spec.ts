import { BadRequestException, NotFoundException } from "@nestjs/common";

import type { CategoriesService } from "../categories/categories.service";
import type { FlowSetUp } from "../editor/flow-set-up";
import { FlowWriteGate } from "../editor/flow-write-gate";
import { HaCommandError } from "../ha/ha-command.error";
import { EMPTY_OVERLAY, type Overlay } from "../overlay/overlay.model";
import { HaList } from "../common/api/ha-list";
import { EntriesService } from "./entries.service";
import type { Entry } from "./entry.model";
import type { NameInFileService } from "./names/name-in-file.service";
import type { EntryRepository, UpdateEntryOptions } from "./repositories/entry.repository";
import type { FlowRunsService } from "./runs/flow-runs.service";

function entry(overrides: Partial<Entry>): Entry {
  return {
    entityId: "script.example",
    kind: "script",
    domain: "script",
    name: "Example",
    icon: null,
    categoryId: null,
    categoryPath: null,
    labels: [],
    area: null,
    state: "off",
    isDisabled: false,
    isHidden: false,
    isInRegistry: true,
    haPage: null,
    isFavorite: false,
    note: null,
    ...overrides,
  };
}

function setup(entries: Entry[], overlayData: Overlay = structuredClone(EMPTY_OVERLAY)) {
  const update = jest.fn().mockResolvedValue(undefined);
  const callService = jest.fn().mockResolvedValue(undefined);
  const findAll = jest.fn<Promise<Entry[]>, []>().mockResolvedValue(entries);
  const findList = jest
    .fn()
    .mockImplementation(async () => new HaList({ items: await findAll(), isHaStarting: false }));
  const findOne = jest.fn((entityId: string) =>
    Promise.resolve(entries.find((item) => item.entityId === entityId) ?? null),
  );
  const findDetails = jest.fn().mockResolvedValue({ aliases: ["Licht draußen"] });
  const findNames = jest.fn().mockResolvedValue({ ownName: null, loadedName: null });
  const hasArea = jest.fn((areaId: string) => Promise.resolve(areaId === "kitchen"));
  const repository: EntryRepository = {
    findAll,
    findList,
    findOne,
    update,
    callService,
    findDetails,
    findNames,
    hasArea,
  };
  const overlay = {
    data: overlayData,
    read: () => Promise.resolve(structuredClone(overlay.data)),
    update: (change: (current: Overlay) => Overlay) => {
      overlay.data = change(structuredClone(overlay.data));
      return Promise.resolve(overlay.data);
    },
  };
  const assign = jest.fn().mockResolvedValue(undefined);
  const categories = { assign } as unknown as CategoriesService;
  const start = jest.fn().mockResolvedValue(undefined);
  const flowRuns = { start } as unknown as FlowRunsService;
  const write = jest.fn().mockResolvedValue("written");
  const read = jest.fn().mockResolvedValue({ status: "same", alias: "x", reason: null });
  const names = { write, read } as unknown as NameInFileService;
  const gate = new FlowWriteGate();
  const afterEnabled = jest.fn().mockResolvedValue("done");
  const flowSetUp = { afterEnabled } as unknown as FlowSetUp;
  const service = new EntriesService(
    repository,
    overlay,
    categories,
    flowRuns,
    names,
    gate,
    flowSetUp,
  );

  return {
    service,
    assign,
    update,
    callService,
    start,
    overlay,
    findAll,
    findOne,
    findDetails,
    findNames,
    write,
    read,
    gate,
    afterEnabled,
  };
}

describe("EntriesService", () => {
  it("returns all entries with extras, sorted by name, ignoring case", async () => {
    const { service } = setup(
      [entry({ name: "gute Nacht", entityId: "script.a" }), entry({ name: "Alles aus" })],
      { ...EMPTY_OVERLAY, favorites: ["script.a"] },
    );

    const entries = await service.findAll();

    expect(entries.map((item) => [item.name, item.isFavorite])).toEqual([
      ["Alles aus", false],
      ["gute Nacht", true],
    ]);
  });

  it("moves an entry using the category scope of its kind", async () => {
    const { service, assign } = setup([
      entry({ entityId: "input_boolean.gaeste", kind: "helper", categoryId: "cat-1" }),
    ]);

    await service.moveToCategory({ entityId: "input_boolean.gaeste", categoryPath: "Haus/Pool" });

    expect(assign).toHaveBeenCalledWith({
      entityId: "input_boolean.gaeste",
      scope: "helpers",
      currentCategoryId: "cat-1",
      targetPath: "Haus/Pool",
    });
  });

  it("throws NotFoundException for an unknown entity", async () => {
    const { service } = setup([]);

    await expect(
      service.moveToCategory({ entityId: "script.nope", categoryPath: null }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("refuses to change YAML entities without registry entry", async () => {
    const { service, assign, update } = setup([
      entry({ entityId: "script.yaml", isInRegistry: false }),
    ]);

    await expect(
      service.moveToCategory({ entityId: "script.yaml", categoryPath: "Haus" }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.update({ entityId: "script.yaml", changes: { name: "X" } }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(assign).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  describe("a new name goes into the config too (Fund 104)", () => {
    it("writes the name into the entry's config before HA's display name", async () => {
      const { service, update, write } = setup([entry({})]);

      await service.update({ entityId: "script.example", changes: { name: " Eingang aus " } });

      expect(write).toHaveBeenCalledWith({
        entry: expect.objectContaining({ entityId: "script.example" }) as Entry,
        name: "Eingang aus",
      });
      expect(write.mock.invocationCallOrder[0]).toBeLessThan(
        update.mock.invocationCallOrder[0] ?? 0,
      );
    });

    it("leaves the config as it is when the name goes back to HA's default or is not changed", async () => {
      const { service, write } = setup([entry({})]);

      await service.update({ entityId: "script.example", changes: { name: " " } });
      await service.update({ entityId: "script.example", changes: { icon: "mdi:lamp" } });

      expect(write).not.toHaveBeenCalled();
    });

    it("changes nothing in HA when the config refuses the name", async () => {
      const { service, update, write } = setup([entry({})]);
      write.mockRejectedValue(new Error("refused"));

      await expect(
        service.update({ entityId: "script.example", changes: { name: "Neu" } }),
      ).rejects.toThrow("refused");
      expect(update).not.toHaveBeenCalled();
    });

    // Fund 99: saving the next version of its own blueprint must not come between them
    it("renames a flow in one go through the gate of flow writes, both steps inside", async () => {
      const { service, update, write, gate } = setup([entry({})]);
      const inside: string[] = [];
      gate.use(async (entityId, task) => {
        inside.push(`start ${entityId}`);
        const result = await task();
        inside.push(`end (config ${write.mock.calls.length}, name ${update.mock.calls.length})`);
        return result;
      });

      await service.update({ entityId: "script.example", changes: { name: "Neu" } });

      expect(inside).toEqual(["start script.example", "end (config 1, name 1)"]);
    });

    it("an icon or a helper's name does not wait for it", async () => {
      const helper = entry({
        entityId: "input_boolean.a",
        kind: "helper",
        domain: "input_boolean",
      });
      const { service, write, gate } = setup([entry({}), helper]);
      const run = jest.fn();
      gate.use(run);

      await service.update({ entityId: "script.example", changes: { icon: "mdi:lamp" } });
      await service.update({ entityId: "input_boolean.a", changes: { name: "Neu" } });

      expect(run).not.toHaveBeenCalled();
      expect(write).toHaveBeenCalledTimes(1);
    });
  });

  it("sends a blank name and icon as null, so HA goes back to its defaults", async () => {
    const { service, update } = setup([entry({})]);

    await service.update({
      entityId: "script.example",
      changes: { name: "  ", icon: "", labelIds: ["licht"] },
    });

    expect(update).toHaveBeenCalledWith({
      entityId: "script.example",
      changes: {
        name: null,
        icon: null,
        labelIds: ["licht"],
      },
    });
  });

  describe("at most 50 labels per entry; one with more from HA may lose some (owner 27.12.)", () => {
    const ids = (count: number) => Array.from({ length: count }, (_, index) => `label_${index}`);
    const withLabels = (count: number) =>
      entry({ labels: ids(count).map((labelId) => ({ labelId, name: labelId, color: null })) });

    it("60 in HA, one taken away: saved", async () => {
      const { service, update } = setup([withLabels(60)]);

      await service.update({ entityId: "script.example", changes: { labelIds: ids(59) } });

      expect(update).toHaveBeenCalledWith({
        entityId: "script.example",
        changes: expect.objectContaining({ labelIds: ids(59) }) as unknown,
      });
    });

    it("60 in HA, one more: refused before anything is written, the name too", async () => {
      const { service, update, write } = setup([withLabels(60)]);

      const saving = service.update({
        entityId: "script.example",
        changes: { name: "Neu", labelIds: ids(61) },
      });

      await expect(saving).rejects.toMatchObject({
        response: { message: "TOO_MANY_LABELS", params: { max: 50 } },
      });
      expect(write).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
    });

    it("50 in HA, one more: refused", async () => {
      const { service, update } = setup([withLabels(50)]);

      await expect(
        service.update({ entityId: "script.example", changes: { labelIds: ids(51) } }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(update).not.toHaveBeenCalled();
    });
  });

  describe("an entry without a name of its own (HA 2026.11 and newer: no area of its own)", () => {
    const entityId = "light.switch_as_light";
    const areaRule = new HaCommandError(
      "invalid_info",
      "An entity without a name of its own cannot have an area of its own",
    );
    const setupRefusing = () => {
      const all = setup([entry({ entityId, kind: "helper", domain: "light" })]);
      all.update.mockImplementation(({ changes }: UpdateEntryOptions) =>
        changes.areaId || changes.name === null ? Promise.reject(areaRule) : Promise.resolve(),
      );
      return all;
    };

    it("says why the area does not work", async () => {
      const { service, update } = setupRefusing();

      await expect(
        service.update({ entityId, changes: { areaId: "kitchen" } }),
      ).rejects.toMatchObject({ response: { message: "ENTRY_AREA_NEEDS_NAME" } });
      expect(update).toHaveBeenCalledTimes(1);
    });

    it("saves everything else and says so", async () => {
      const { service, update } = setupRefusing();

      await expect(
        service.update({ entityId, changes: { areaId: "kitchen", icon: "mdi:lamp" } }),
      ).rejects.toMatchObject({ response: { message: "ENTRY_AREA_NEEDS_NAME_REST_SAVED" } });
      expect(update).toHaveBeenLastCalledWith({ entityId, changes: { icon: "mdi:lamp" } });
    });

    it("keeps the name when only its removal is refused, because an area is set", async () => {
      const { service, update } = setupRefusing();

      await expect(
        service.update({ entityId, changes: { name: " ", icon: "mdi:lamp" } }),
      ).rejects.toMatchObject({ response: { message: "ENTRY_AREA_NEEDS_NAME_REST_SAVED" } });
      expect(update).toHaveBeenLastCalledWith({ entityId, changes: { icon: "mdi:lamp" } });
    });

    it("takes the area together with a name", async () => {
      const { service, update } = setup([entry({ entityId, kind: "helper", domain: "light" })]);

      await service.update({ entityId, changes: { areaId: "kitchen", name: "Lamp" } });

      expect(update).toHaveBeenCalledWith({
        entityId,
        changes: { areaId: "kitchen", name: "Lamp" },
      });
    });
  });

  it("refuses an area HA does not have, before anything is sent (older HA would keep it)", async () => {
    const { service, update } = setup([entry({})]);

    await expect(
      service.update({ entityId: "script.example", changes: { areaId: "gone", icon: "mdi:lamp" } }),
    ).rejects.toMatchObject({ response: { message: "AREA_NOT_FOUND" } });
    expect(update).not.toHaveBeenCalled();
  });

  it("passes on why HA refuses anything else", async () => {
    const { service, update } = setup([entry({})]);
    update.mockRejectedValue(new HaCommandError("invalid_format", "Not a valid icon"));

    await expect(
      service.update({ entityId: "script.example", changes: { icon: "x" } }),
    ).rejects.toMatchObject({
      response: { message: "ENTRY_UPDATE_REFUSED", params: { reason: "Not a valid icon" } },
    });
  });

  describe("enabling an automation or script (Fund 112)", () => {
    it("lets HA set it up after the registry has it enabled, and says what came of it", async () => {
      const { service, update, afterEnabled } = setup([entry({ isDisabled: true })]);
      const order: string[] = [];
      update.mockImplementation(() => Promise.resolve(void order.push("registry")));
      afterEnabled.mockImplementation(() => Promise.resolve(order.push("set up") && "pending"));

      const saved = await service.update({
        entityId: "script.example",
        changes: { isDisabled: false },
      });

      expect(order).toEqual(["registry", "set up"]);
      expect(afterEnabled).toHaveBeenCalledWith("script.example");
      expect(saved.flowSetUp).toBe("pending");
    });

    it("reloads nothing for an entry that was not disabled, nor when it is disabled", async () => {
      const { service, afterEnabled } = setup([entry({})]);

      const saved = await service.update({
        entityId: "script.example",
        changes: { isDisabled: false, icon: "mdi:lamp" },
      });
      await service.update({ entityId: "script.example", changes: { isDisabled: true } });

      expect(afterEnabled).not.toHaveBeenCalled();
      expect(saved).not.toHaveProperty("flowSetUp");
    });

    it("leaves the answer as it was when there was nothing to set up (a helper)", async () => {
      const helper = entry({ entityId: "input_boolean.x", kind: "helper", isDisabled: true });
      const { service, afterEnabled } = setup([helper]);
      afterEnabled.mockResolvedValue(null);

      const saved = await service.update({
        entityId: "input_boolean.x",
        changes: { isDisabled: false },
      });

      expect(saved).not.toHaveProperty("flowSetUp");
    });
  });

  it("leaves a lost connection what it is", async () => {
    const { service, update } = setup([entry({})]);
    update.mockRejectedValue(new Error("Cannot reach Home Assistant"));

    await expect(
      service.update({ entityId: "script.example", changes: { icon: "mdi:lamp" } }),
    ).rejects.toThrow("Cannot reach Home Assistant");
  });

  it("cleans aliases: trimmed, no blanks, each name once", async () => {
    const { service, update } = setup([entry({})]);

    await service.update({
      entityId: "script.example",
      changes: { aliases: [" Licht ", "", "licht", "Lampe"] },
    });

    const [[sent]] = update.mock.calls as [[UpdateEntryOptions]];
    expect(sent.entityId).toBe("script.example");
    expect(sent.changes.aliases).toEqual(["Licht", "Lampe"]);
  });

  it("keeps an alias HA has with a tab, read from HA; refuses a new one (way A, 0.18.0)", async () => {
    const TAB = String.fromCharCode(9);
    const { service, update, findDetails } = setup([entry({})]);
    findDetails.mockResolvedValue({ aliases: [`Licht${TAB}Flur`] });

    await service.update({
      entityId: "script.example",
      changes: { aliases: [`Licht${TAB}Flur`, "Lampe"] },
    });
    expect(update).toHaveBeenCalledTimes(1);
    expect(findDetails).toHaveBeenCalledWith("script.example");

    await expect(
      service.update({ entityId: "script.example", changes: { aliases: [`Lampe${TAB}Neu`] } }),
    ).rejects.toMatchObject({ response: { message: "ENTRY_NAME_CHARACTERS" } });
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("maps actions to the service of the domain", async () => {
    const { service, callService } = setup([
      entry({ entityId: "automation.licht", domain: "automation", kind: "automation" }),
      entry({ entityId: "input_button.klingel", domain: "input_button", kind: "helper" }),
    ]);

    await service.runAction({ entityId: "automation.licht", action: "turnOff" });
    await service.runAction({ entityId: "input_button.klingel", action: "run" });

    expect(callService).toHaveBeenNthCalledWith(1, {
      domain: "automation",
      service: "turn_off",
      entityId: "automation.licht",
    });
    expect(callService).toHaveBeenNthCalledWith(2, {
      domain: "input_button",
      service: "press",
      entityId: "input_button.klingel",
    });
  });

  it("runs automations and scripts the way that knows whether HA started them", async () => {
    const automation = entry({ entityId: "automation.licht", domain: "automation" });
    const { service, callService, start } = setup([
      { ...automation, kind: "automation", name: "Licht" },
      entry({ entityId: "script.abend", name: "Abend" }),
      entry({ entityId: "scene.kino", domain: "scene", kind: "scene" }),
    ]);

    await service.runAction({ entityId: "automation.licht", action: "run" });
    await service.runAction({ entityId: "script.abend", action: "run" });
    await service.runAction({ entityId: "scene.kino", action: "run" });

    const started = (start.mock.calls as [Entry][]).map(([item]) => [item.entityId, item.name]);
    expect(started).toEqual([
      ["automation.licht", "Licht"],
      ["script.abend", "Abend"],
    ]);
    expect(callService).toHaveBeenCalledTimes(1);
    expect(callService).toHaveBeenCalledWith({
      domain: "scene",
      service: "turn_on",
      entityId: "scene.kino",
    });
  });

  it("rejects actions the domain does not have", async () => {
    const { service, callService } = setup([entry({ entityId: "scene.kino", domain: "scene" })]);

    await expect(
      service.runAction({ entityId: "scene.kino", action: "turnOff" }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(callService).not.toHaveBeenCalled();
  });

  it("stores favorite and note in the overlay", async () => {
    const { service, overlay } = setup([entry({})]);

    await service.updateExtras({
      entityId: "script.example",
      extras: { isFavorite: true, note: "Wichtig" },
    });

    expect(overlay.data).toMatchObject({
      favorites: ["script.example"],
      notes: { "script.example": "Wichtig" },
    });
  });

  it("asks for the name in the file with the name the user gave the entry in the registry", async () => {
    const { service, findNames, read } = setup([entry({ name: "Geladener Name" })]);

    await service.nameInFile("script.example");
    findNames.mockResolvedValueOnce({ ownName: "Eigener Name", loadedName: "Geladener Name" });
    await service.nameInFile("script.example");

    expect(read.mock.calls.map(([asked]) => (asked as { ownName: unknown }).ownName)).toEqual([
      null,
      "Eigener Name",
    ]);
    // What a scene or helper from YAML keeps in its file (Session 147 question 3)
    expect(read).toHaveBeenLastCalledWith(
      expect.objectContaining({ loadedName: "Geladener Name" }),
    );
  });

  it("places a copy and switches it off without loading every entry", async () => {
    const { service, update, callService, findAll, findOne } = setup([]);

    await service.placeCopy({
      entityId: "automation.copy",
      labelIds: ["garden"],
      areaId: "kitchen",
    });
    await service.switchOffCopy("automation.copy");

    expect(update).toHaveBeenCalledWith({
      entityId: "automation.copy",
      changes: { name: null, labelIds: ["garden"], areaId: "kitchen" },
    });
    expect(callService).toHaveBeenCalledWith({
      domain: "automation",
      service: "turn_off",
      entityId: "automation.copy",
    });
    expect(findAll).not.toHaveBeenCalled();
    expect(findOne).not.toHaveBeenCalled();
  });

  it("writes nothing for a copy HA has no entry for, or an area that is gone", async () => {
    const { service, update, findDetails } = setup([]);

    await expect(
      service.placeCopy({ entityId: "automation.copy", labelIds: [], areaId: "gone" }),
    ).rejects.toMatchObject({ response: { message: "AREA_NOT_FOUND" } });
    findDetails.mockResolvedValueOnce(null);
    await expect(
      service.placeCopy({ entityId: "automation.copy", labelIds: [], areaId: null }),
    ).rejects.toMatchObject({ response: { message: "ENTRY_NOT_FOUND" } });
    expect(update).not.toHaveBeenCalled();
  });

  it("reads the details of one entry without loading every entry", async () => {
    const { service, findAll, findOne, findDetails } = setup([entry({})]);

    await expect(service.details("script.example")).resolves.toEqual({
      aliases: ["Licht draußen"],
    });
    expect(findDetails).toHaveBeenCalledWith("script.example");
    expect(findAll).not.toHaveBeenCalled();
    expect(findOne).not.toHaveBeenCalled();
  });

  it("refuses details for an entity without a registry entry", async () => {
    const { service, findDetails } = setup([]);
    findDetails.mockResolvedValueOnce(null);

    await expect(service.details("automation.yaml_only")).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
