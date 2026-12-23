import { Logger, NotFoundException } from "@nestjs/common";

import { createDemoHome } from "../demo/demo-home";
import { DemoHaConnectionService, DemoHaRestService } from "../demo/demo-ha.services";
import { FakeHa } from "../demo/fake-ha";
import { HaCommandError } from "../ha/ha-command.error";
import { HaTimeoutError } from "../ha/ha-timeout.error";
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
      // The editor asks whether the flow is disabled in HA before it gives up (Fund 109)
      loadRegistryEntries: jest.fn().mockResolvedValue({ "automation.x": null }),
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
    const serviceWith = (disabledBy: string | null, inFile: typeof stored | null = stored) => {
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
        loadStoredConfig: jest.fn().mockResolvedValue(inFile),
      } as unknown as EditorRepository;
      return new EditorService(editor, noVersions);
    };

    // Fund 116, measured on HA 2026.12.3: an automation from a package that is disabled in HA
    // said "gibt es in Home Assistant nicht mehr" (FLOW_GONE), although it is there
    it("is not gone when no file HA hands out has it: the answer says what is", async () => {
      const service = serviceWith("user", null);

      for (const load of [
        () => service.getFlow("automation.off"),
        () => service.requireStoredFlow("automation.off"),
      ]) {
        await expect(load()).rejects.toMatchObject({
          status: 404,
          response: { message: "FLOW_DISABLED_ELSEWHERE", params: { entityId: "automation.off" } },
        });
      }
    });

    // Fund 2 of the counter-review of Session 154: a read of automations.yaml that failed (time
    // limit, answer too large, an error of HA) said "not in automations.yaml (e.g. a package)"
    it("passes a failed read of its file on: only HA's 'not found' means another file", async () => {
      const failed = new HaTimeoutError("GET config/automation/config/k1");
      const editor = {
        loadConfig: jest.fn().mockRejectedValue(new HaCommandError("not_found", "Not found")),
        loadRegistryEntries: jest.fn().mockResolvedValue({
          "automation.off": { entity_id: "automation.off", unique_id: "k1", disabled_by: "user" },
        }),
        loadStoredConfig: jest.fn().mockRejectedValue(failed),
      } as unknown as EditorRepository;
      const service = new EditorService(editor, noVersions);

      await expect(service.getFlow("automation.off")).rejects.toBe(failed);
      await expect(service.requireStoredFlow("automation.off")).rejects.toBe(failed);
    });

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
      await expect(serviceWith(null).getFlow("automation.off")).rejects.toMatchObject({
        response: { message: "FLOW_GONE" },
      });
    });
  });

  // Fund 109, seen on HA 2026.12.3: the flow tab of a flow disabled in HA said "gibt es in Home
  // Assistant nicht mehr" (404 FLOW_GONE), while every write already read it from its file.
  describe("opened in the editor while it is disabled in HA", () => {
    const own = {
      id: "k1",
      alias: "Off",
      triggers: [{ trigger: "event", event_type: "x" }],
      actions: [{ action: "light.turn_on", target: { entity_id: "light.hall" } }],
    };
    const fromBlueprint = {
      id: "k1",
      alias: "Off",
      mode: "restart",
      use_blueprint: { path: "homeace/own.yaml", input: { lamp: "light.hall" } },
    };
    const filled = {
      mode: "single",
      triggers: [{ trigger: "event", event_type: "x" }],
      actions: [{ action: "light.turn_on", target: { entity_id: "light.hall" } }],
    };
    const serviceWith = (
      stored: Record<string, unknown>,
      fill: () => Promise<Record<string, unknown>> = () => Promise.resolve(filled),
    ) => {
      const fillBlueprint = jest.fn(fill);
      const editor = {
        loadConfig: jest.fn().mockRejectedValue(new HaCommandError("not_found", "Not found")),
        loadRegistryEntries: jest.fn().mockResolvedValue({
          "automation.off": { entity_id: "automation.off", unique_id: "k1", disabled_by: "user" },
        }),
        loadStorageKey: jest.fn(({ config }: { config: { id: string } }) => config.id),
        loadStoredConfig: jest.fn().mockResolvedValue(stored),
        loadStates: jest
          .fn()
          .mockResolvedValue([
            { entity_id: "light.hall", state: "on", attributes: { friendly_name: "Hall" } },
          ]),
        fillBlueprint,
      } as unknown as EditorRepository;
      return { service: new EditorService(editor, noVersions), fillBlueprint };
    };

    it("shows the flow of its file, editable like an active one", async () => {
      const { service, fillBlueprint } = serviceWith(own);

      await expect(service.getFlow("automation.off")).resolves.toMatchObject({
        entityId: "automation.off",
        config: own,
        isEditable: true,
        blueprint: null,
        entityNames: { "light.hall": "Hall" },
      });
      expect(fillBlueprint).not.toHaveBeenCalled();
    });

    it("shows one from a blueprint filled in, as HA hands out an active one", async () => {
      const { service, fillBlueprint } = serviceWith(fromBlueprint);
      const flow = await service.getFlow("automation.off");

      // The flow's own keys win over the blueprint's and `use_blueprint` is gone, like in HA
      expect(flow.config).toEqual({ ...filled, id: "k1", alias: "Off", mode: "restart" });
      expect(flow).toMatchObject({
        isEditable: false,
        blueprint: "homeace/own.yaml",
        ownMode: "restart",
      });
      expect(fillBlueprint).toHaveBeenCalledWith({
        kind: "automation",
        path: "homeace/own.yaml",
        input: { lamp: "light.hall" },
      });
    });

    it("shows what the file says when HA cannot fill the blueprint (file gone, value missing)", async () => {
      const refused = () => Promise.reject(new HaCommandError("unknown_error", "Missing input"));
      const { service } = serviceWith(fromBlueprint, refused);

      await expect(service.getFlow("automation.off")).resolves.toMatchObject({
        config: fromBlueprint,
        isEditable: false,
        blueprint: "homeace/own.yaml",
      });
    });
  });
});
