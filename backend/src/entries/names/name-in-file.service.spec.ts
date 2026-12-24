import { BadRequestException, Logger } from "@nestjs/common";

import type { EditorService } from "../../editor/editor.service";
import type { EditorRepository } from "../../editor/repositories/editor.repository";
import type { HelperRepository } from "../../helpers/repositories/helper.repository";
import type { SceneRepository } from "../../scenes/repositories/scene.repository";
import type { VersionsService } from "../../versions/versions.service";
import type { Entry } from "../entry.model";
import { NameInFileService } from "./name-in-file.service";

type Stored = Record<string, unknown>;

function setUp({
  flow = null,
  scene = null,
  helper = null,
  platform = "input_boolean",
}: {
  flow?: Stored | null;
  scene?: Stored | null;
  helper?: Stored | null;
  platform?: string;
} = {}) {
  const requireStoredFlow = jest.fn(() =>
    flow
      ? Promise.resolve({ kind: "script", key: "flur_kopie", stored: flow })
      : Promise.reject(new BadRequestException({ message: "FLOW_NOT_EDITABLE" })),
  );
  const saveConfig = jest.fn().mockResolvedValue(undefined);
  const saveScene = jest.fn().mockResolvedValue(undefined);
  const updateHelper = jest.fn().mockResolvedValue(undefined);
  const recordSaved = jest.fn().mockResolvedValue(true);
  const service = new NameInFileService(
    { requireStoredFlow } as unknown as EditorService,
    {
      saveConfig,
      loadConfig: () => Promise.resolve({ alias: "Paket-Name" }),
    } as unknown as EditorRepository,
    {
      findStorageId: () => Promise.resolve(scene ? "1700" : null),
      loadConfig: () => Promise.resolve(scene),
      saveConfig: saveScene,
    } as unknown as SceneRepository,
    {
      findRegistration: () => Promise.resolve({ platform, uniqueId: "gast", categoryId: null }),
      findStored: () => Promise.resolve(helper),
      update: updateHelper,
    } as unknown as HelperRepository,
    {
      recordSaved,
      keepCurrent: () => Promise.resolve(true),
      closeOpen: () => Promise.resolve(),
    } as unknown as VersionsService,
  );
  return { service, saveConfig, saveScene, updateHelper, recordSaved };
}

const entryOf = (entityId: string, kind: Entry["kind"]) => ({ entry: { entityId, kind } });

describe("NameInFileService (Fund 104: renaming writes the name where it stands)", () => {
  it("writes the alias of a script in scripts.yaml, and its versions tab shows it", async () => {
    const { service, saveConfig, recordSaved } = setUp({
      flow: { alias: "Flur aus (Kopie)", sequence: [{ delay: 1 }] },
    });

    const result = await service.write({
      ...entryOf("script.flur_kopie", "script"),
      name: "Eingang aus",
    });

    expect(result).toBe("written");
    expect(saveConfig).toHaveBeenCalledWith({
      kind: "script",
      key: "flur_kopie",
      config: { alias: "Eingang aus", sequence: [{ delay: 1 }] },
    });
    expect(recordSaved).toHaveBeenCalledWith({ entityId: "script.flur_kopie" });
  });

  it("leaves a flow outside automations.yaml / scripts.yaml as it is", async () => {
    const { service, saveConfig } = setUp({ flow: null });

    const result = await service.write({ ...entryOf("automation.pkg", "automation"), name: "X" });

    expect(result).toBe("kept");
    expect(saveConfig).not.toHaveBeenCalled();
  });

  it("writes nothing when the alias is the name already, or a number would come back rounded", async () => {
    const same = setUp({ flow: { alias: "X" } });
    const unsafe = setUp({ flow: { alias: "Y", actions: [{ delay: 2 ** 60 }] } });

    expect(await same.service.write({ ...entryOf("script.x", "script"), name: "X" })).toBe("same");
    expect(await unsafe.service.write({ ...entryOf("script.x", "script"), name: "X" })).toBe(
      "kept",
    );
    expect(same.saveConfig).not.toHaveBeenCalled();
    expect(unsafe.saveConfig).not.toHaveBeenCalled();
  });

  it("writes the name of a scene in scenes.yaml; a scene from elsewhere keeps its own", async () => {
    const inFile = setUp({ scene: { id: "1700", name: "Abend", entities: {} } });
    const outside = setUp({ scene: null });

    expect(await inFile.service.write({ ...entryOf("scene.abend", "scene"), name: "Kino" })).toBe(
      "written",
    );
    expect(inFile.saveScene).toHaveBeenCalledWith({
      id: "1700",
      config: { id: "1700", name: "Kino", entities: {} },
    });
    expect(await outside.service.write({ ...entryOf("scene.pkg", "scene"), name: "Kino" })).toBe(
      "kept",
    );
  });

  it("writes the name of a stored helper and sends everything else along unchanged", async () => {
    const { service, updateHelper } = setUp({
      helper: { id: "gast", name: "Gast", icon: "mdi:account", initial: true },
    });

    const result = await service.write({
      ...entryOf("input_boolean.gast", "helper"),
      name: "Besuch",
    });

    expect(result).toBe("written");
    expect(updateHelper).toHaveBeenCalledWith({
      type: "input_boolean",
      helperId: "gast",
      payload: { name: "Besuch", icon: "mdi:account", initial: true },
    });
  });

  it("has nothing to write for a helper that is a config entry (group, template)", async () => {
    const { service, updateHelper } = setUp({ platform: "group" });

    const result = await service.write({ ...entryOf("light.gruppe", "helper"), name: "Flur" });

    expect(result).toBe("none");
    expect(updateHelper).not.toHaveBeenCalled();
  });
});

describe("NameInFileService: reading and aligning (0.17.3, questions 4 and 4b)", () => {
  const named = (entityId: string, kind: Entry["kind"], ownName: string | null) => ({
    entityId,
    kind,
    ownName,
  });

  it("reads whether the file says another name, and why HomeAce may not write it", async () => {
    const differs = setUp({ flow: { alias: "Flur aus", sequence: [] } });
    const outside = setUp({ flow: null });
    const number = setUp({ flow: { alias: "Flur aus", sequence: [{ delay: 2 ** 60 }] } });
    const integration = setUp();

    expect(await differs.service.read(named("script.flur", "script", "Eingang aus"))).toEqual({
      status: "differs",
      alias: "Flur aus",
      reason: null,
    });
    expect(await outside.service.read(named("script.pkg", "script", "Eingang aus"))).toEqual({
      status: "kept",
      alias: "Paket-Name",
      reason: "outside",
    });
    expect(await number.service.read(named("script.n", "script", "Eingang aus"))).toEqual({
      status: "kept",
      alias: "Flur aus",
      reason: "number",
    });
    expect(
      await integration.service.read({
        ...named("scene.hue", "scene", "Kino"),
        isIntegrationScene: true,
      }),
    ).toEqual({ status: "none", alias: null, reason: null });
  });

  it("writes only the name, and only while the file still says what the page showed", async () => {
    const stored = { alias: "Flur aus", sequence: [{ delay: 1 }], mode: "single" };
    const fresh = setUp({ flow: stored });
    const moved = setUp({ flow: { ...stored, alias: "Flur zu" } });

    const entry = named("script.flur", "script", "Eingang aus");
    expect(await fresh.service.align({ entry, alias: "Flur aus" })).toBe("written");
    expect(fresh.saveConfig).toHaveBeenCalledWith({
      kind: "script",
      key: "flur_kopie",
      config: { ...stored, alias: "Eingang aus" },
    });
    expect(fresh.recordSaved).toHaveBeenCalledWith({ entityId: "script.flur" });

    expect(await moved.service.align({ entry, alias: "Flur aus" })).toBe("changed");
    expect(moved.saveConfig).not.toHaveBeenCalled();
  });

  it("offers and writes nothing for an entry without a name of its own in the registry", async () => {
    // The alias was changed by hand in the file and HA has not reloaded: the entry still shows the
    // loaded name, which must never be written over the newer one (Session 151, note B)
    const { service, saveConfig } = setUp({ flow: { alias: "Eingang aus", sequence: [] } });
    const entry = named("script.flur", "script", null);

    expect(await service.read(entry)).toEqual({
      status: "same",
      alias: "Eingang aus",
      reason: null,
    });
    expect(await service.align({ entry, alias: "Eingang aus" })).toBe("same");
    expect(saveConfig).not.toHaveBeenCalled();
  });

  it("logs the old and the new name on one line: the way back for a helper, which keeps no version", async () => {
    const log = jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
    const lineBreak = String.fromCharCode(10);
    const helper = setUp({
      helper: { id: "gast", name: "Gast" + lineBreak + "alt", initial: true },
    });

    await helper.service.align({
      entry: named("input_boolean.gast", "helper", "Besuch"),
      alias: "Gast" + lineBreak + "alt",
    });
    await helper.service.write({ ...entryOf("input_boolean.gast", "helper"), name: "Besuch 2" });

    const lines = log.mock.calls.map(([line]) => String(line));
    log.mockRestore();
    expect(lines).toHaveLength(2);
    expect(lines.every((line) => !line.includes(lineBreak))).toBe(true);
    expect(lines[0]).toContain("input_boolean.gast");
    expect(lines[0]).toContain(
      JSON.stringify("Gast" + lineBreak + "alt") + " to " + JSON.stringify("Besuch"),
    );
    expect(lines[1]).toContain(
      JSON.stringify("Gast" + lineBreak + "alt") + " to " + JSON.stringify("Besuch 2"),
    );
  });

  it("aligns nothing that is the same already, or that HomeAce may not write", async () => {
    const same = setUp({ flow: { alias: "Eingang aus" } });
    const outside = setUp({ flow: null });
    const entry = named("script.flur", "script", "Eingang aus");

    expect(await same.service.align({ entry, alias: "Flur aus" })).toBe("same");
    expect(await outside.service.align({ entry, alias: "Paket-Name" })).toBe("kept");
    expect(same.saveConfig).not.toHaveBeenCalled();
    expect(outside.saveConfig).not.toHaveBeenCalled();
  });

  it("aligns a scene and a stored helper by the same writing as a rename", async () => {
    const scene = setUp({ scene: { id: "1700", name: "Abend", entities: {} } });
    const helper = setUp({ helper: { id: "gast", name: "Gast", initial: true } });

    expect(
      await scene.service.align({ entry: named("scene.abend", "scene", "Kino"), alias: "Abend" }),
    ).toBe("written");
    expect(scene.saveScene).toHaveBeenCalledWith({
      id: "1700",
      config: { id: "1700", name: "Kino", entities: {} },
    });
    expect(
      await helper.service.align({
        entry: named("input_boolean.gast", "helper", "Besuch"),
        alias: "Gast",
      }),
    ).toBe("written");
    expect(helper.updateHelper).toHaveBeenCalledWith({
      type: "input_boolean",
      helperId: "gast",
      payload: { name: "Besuch", initial: true },
    });
  });
});
