import { BadRequestException } from "@nestjs/common";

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
  const recordSaved = jest.fn().mockResolvedValue(undefined);
  const service = new NameInFileService(
    { requireStoredFlow } as unknown as EditorService,
    { saveConfig } as unknown as EditorRepository,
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
    { recordSaved } as unknown as VersionsService,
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
