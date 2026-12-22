import { Logger, NotFoundException } from "@nestjs/common";

import { createDemoHome } from "../demo/demo-home";
import { DemoHaConnectionService, DemoHaRestService } from "../demo/demo-ha.services";
import { FakeHa } from "../demo/fake-ha";
import { HaCommandError } from "../ha/ha-command.error";
import { HA_REST_PATH } from "../ha/ha.constants";
import { EditorService } from "./editor.service";
import type { EditorRepository } from "./repositories/editor.repository";
import { HaEditorRepository } from "./repositories/ha-editor.repository";
import type { VersionsService } from "src/versions/versions.service";

const noVersions = {} as VersionsService;

/** A flow that HA has deleted, or does not find while it reloads its automations. */
describe("a flow HA does not find", () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  it("is gone (404, FLOW_GONE), when it vanished between the list and opening it", async () => {
    const fake = new FakeHa(createDemoHome());
    const editor = new HaEditorRepository(
      new DemoHaConnectionService(fake),
      new DemoHaRestService(fake),
    );
    const service = new EditorService(editor, noVersions);
    const entityId = "automation.terrace_light_on_motion";
    const { key } = await service.requireStoredFlow(entityId);

    fake.restDelete(HA_REST_PATH.automationConfig + key);

    for (const load of [
      () => service.getFlow(entityId),
      () => service.requireStoredFlow(entityId),
    ]) {
      await expect(load()).rejects.toBeInstanceOf(NotFoundException);
    }
    await expect(service.getFlow(entityId)).rejects.toMatchObject({
      response: { message: "FLOW_GONE", params: { entityId } },
    });
  });

  it("passes every other error of HA on as it is", async () => {
    const refused = new HaCommandError("unknown_error", "Something else");
    const editor = {
      loadConfig: jest.fn().mockRejectedValue(refused),
    } as unknown as EditorRepository;
    const service = new EditorService(editor, noVersions);

    await expect(service.getFlow("automation.x")).rejects.toBe(refused);
  });

  // Fund 85 b, seen on HA 2026.12.3: HA never sets up a flow disabled in HA, so `automation/config`
  // does not find it, while automations.yaml still has it. Plan and save of a version read it there.
  describe("because it is disabled in HA", () => {
    const stored = {
      id: "k1",
      alias: "Off",
      use_blueprint: { path: "homeace/own.yaml", input: { word: "b" } },
    };
    const serviceWith = (disabledBy: string | null) => {
      const editor = {
        loadConfig: jest.fn().mockRejectedValue(new HaCommandError("not_found", "Not found")),
        loadRegistryEntries: jest.fn().mockResolvedValue({
          "automation.off": {
            entity_id: "automation.off",
            unique_id: "k1",
            disabled_by: disabledBy,
          },
        }),
        loadStorageKey: jest.fn(({ config }: { config: { id: string } }) => config.id),
        loadStoredConfig: jest.fn().mockResolvedValue(stored),
      } as unknown as EditorRepository;
      return new EditorService(editor, noVersions);
    };

    it("is read from its file for its blueprint and every write", async () => {
      const service = serviceWith("user");

      await expect(service.requireStoredFlow("automation.off")).resolves.toEqual({
        kind: "automation",
        key: "k1",
        stored,
      });
      await expect(service.getBlueprintUse("automation.off")).resolves.toMatchObject({
        path: "homeace/own.yaml",
        input: { word: "b" },
      });
    });

    it("stays gone when the registry does not say disabled", async () => {
      await expect(serviceWith(null).requireStoredFlow("automation.off")).rejects.toMatchObject({
        response: { message: "FLOW_GONE" },
      });
    });
  });
});
