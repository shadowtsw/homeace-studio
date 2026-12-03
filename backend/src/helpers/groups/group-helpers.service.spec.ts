import { BadRequestException, Logger, NotFoundException } from "@nestjs/common";

import type { CategoriesService } from "../../categories/categories.service";
import { HaRestError } from "../../ha/ha-rest.service";
import type { HaEntityRegistryEntry, HaState } from "../../ha/ha.types";
import { EMPTY_OVERLAY, type Overlay } from "../../overlay/overlay.model";
import type {
  FlowStep,
  FlowStepOptions,
  GroupEntry,
  GroupsRepository,
  SetHiddenByOptions,
} from "./groups.repository";
import { GroupHelpersService } from "./group-helpers.service";

const KINDS = ["binary_sensor", "light", "sensor", "switch"];
const MEMBER_DOMAINS: Record<string, string[]> = {
  binary_sensor: ["binary_sensor"],
  light: ["light"],
  sensor: ["sensor", "number", "input_number"],
  switch: ["switch"],
};

type StoredGroup = { kind: string; title: string; options: Record<string, unknown> };
type Flow = { mode: "create" | "options"; kind?: string; entryId?: string };

/** An entry ID as HA makes them: 26 characters. */
const entryIdOf = (index: number): string =>
  `01JDXQ2V3W4X5Y6Z7A8B9C${String(index).padStart(4, "0")}`;
const flowIdOf = (index: number): string => index.toString(16).padStart(32, "0");

function registryEntry(entityId: string, extra: Partial<HaEntityRegistryEntry> = {}) {
  return {
    id: `r${entityId.replace(/\W/g, "")}`,
    entity_id: entityId,
    unique_id: entityId,
    name: null,
    original_name: null,
    icon: null,
    platform: "demo",
    config_entry_id: null,
    categories: {},
    labels: [],
    area_id: null,
    disabled_by: null,
    hidden_by: null,
    ...extra,
  } as HaEntityRegistryEntry;
}

/**
 * HA's group dialogs in memory, as HA 2026.12 answers them: the menu of kinds, a form per kind,
 * `create_entry` with the entry ID, the options form with what is stored, and on every save "hide
 * members" written to every member (HA's own behaviour).
 */
class FakeGroups implements GroupsRepository {
  entries = new Map<string, StoredGroup>();
  registryEntries: HaEntityRegistryEntry[] = [];
  stateList: HaState[] = [];
  flows = new Map<string, Flow>();
  sent: { step: string; body: Record<string, unknown> }[] = [];
  deleted: string[] = [];
  closed: string[] = [];
  /** Changes HA's answer to an opened options dialog. */
  openAnswer: (step: FlowStep) => FlowStep = (step) => step;
  /** HA's answer to a submitted options form; by default it takes it. */
  refuse: Record<string, string> | null = null;
  submitting = 0;
  mostAtOnce = 0;
  private nextFlow = 1;
  private nextEntry = 1;

  constructor(entityIds: string[]) {
    for (const entityId of entityIds) this.addEntity(entityId);
  }

  addEntity(entityId: string, extra: Partial<HaEntityRegistryEntry> = {}): void {
    this.registryEntries.push(registryEntry(entityId, extra));
    this.stateList.push({ entity_id: entityId, state: "off", attributes: {} });
  }

  /** A group helper as HA keeps it: config entry, registry entry, state. */
  addGroup(entityId: string, options: Record<string, unknown>): string {
    const entryId = entryIdOf(this.nextEntry++);
    const [kind = ""] = entityId.split(".");
    this.entries.set(entryId, {
      kind,
      title: entityId,
      options: { hide_members: false, ...options },
    });
    this.addEntity(entityId, { platform: "group", config_entry_id: entryId, unique_id: entryId });
    return entryId;
  }

  hiddenBy(entityId: string): string | null {
    return this.registryEntries.find((entry) => entry.entity_id === entityId)?.hidden_by ?? null;
  }

  setHidden(entityId: string, hiddenBy: string | null): void {
    const entry = this.registryEntries.find((item) => item.entity_id === entityId);
    if (entry) entry.hidden_by = hiddenBy;
  }

  private schema(kind: string, stored?: Record<string, unknown>): Record<string, unknown>[] {
    const suggest = (name: string) =>
      stored && name in stored ? { description: { suggested_value: stored[name] } } : {};
    const fields: Record<string, unknown>[] = [];
    if (!stored) fields.push({ name: "name", required: true, selector: { text: {} } });
    fields.push({
      name: "entities",
      required: true,
      ...suggest("entities"),
      selector: { entity: { domain: MEMBER_DOMAINS[kind], multiple: true } },
    });
    fields.push({
      name: "hide_members",
      required: true,
      default: false,
      ...suggest("hide_members"),
      selector: { boolean: {} },
    });
    if (kind === "light" || kind === "switch" || kind === "binary_sensor") {
      fields.push({ name: "all", required: true, default: false, ...suggest("all"), selector: {} });
    }
    if (kind === "sensor") {
      fields.push({
        name: "type",
        required: true,
        ...suggest("type"),
        selector: { select: { options: ["sum", "mean"] } },
      });
      if (stored) {
        fields.push({
          name: "ignore_non_numeric",
          required: true,
          default: false,
          ...suggest("ignore_non_numeric"),
          selector: { boolean: {} },
        });
      }
    }
    return fields;
  }

  private openFlow(flow: Flow): string {
    const flowId = flowIdOf(this.nextFlow++);
    this.flows.set(flowId, flow);
    return flowId;
  }

  startCreate(): Promise<FlowStep> {
    const flowId = this.openFlow({ mode: "create" });
    return Promise.resolve({
      type: "menu",
      flow_id: flowId,
      handler: "group",
      menu_options: KINDS,
    });
  }

  continueCreate({ flowId, body }: FlowStepOptions): Promise<FlowStep> {
    const flow = this.flows.get(flowId);
    if (!flow || flow.mode !== "create") throw new HaRestError(404, "flow not found");
    this.sent.push({ step: "create", body });

    if (!flow.kind) {
      flow.kind = body.next_step_id as string;
      return Promise.resolve({
        type: "form",
        flow_id: flowId,
        handler: "group",
        step_id: flow.kind,
        data_schema: this.schema(flow.kind),
      });
    }

    const entryId = entryIdOf(this.nextEntry++);
    const { name, ...options } = body;
    this.entries.set(entryId, { kind: flow.kind, title: name as string, options });
    this.registryEntries.push(
      registryEntry(`${flow.kind}.${String(name).toLowerCase()}`, {
        platform: "group",
        config_entry_id: entryId,
        unique_id: entryId,
      }),
    );
    this.flows.delete(flowId);
    return Promise.resolve({
      type: "create_entry",
      flow_id: flowId,
      result: { entry_id: entryId },
    });
  }

  closeCreate(flowId: string): Promise<void> {
    this.closed.push(flowId);
    this.flows.delete(flowId);
    return Promise.resolve();
  }

  openOptions(entryId: string): Promise<FlowStep> {
    const group = this.entries.get(entryId);
    if (!group) return Promise.reject(new HaRestError(500, "Internal Server Error"));

    const flowId = this.openFlow({ mode: "options", kind: group.kind, entryId });
    return Promise.resolve(
      this.openAnswer({
        type: "form",
        flow_id: flowId,
        handler: entryId,
        step_id: group.kind,
        data_schema: this.schema(group.kind, group.options),
      }),
    );
  }

  async submitOptions({ flowId, body }: FlowStepOptions): Promise<FlowStep> {
    const flow = this.flows.get(flowId);
    if (!flow?.entryId) throw new HaRestError(404, "flow not found");
    this.sent.push({ step: "options", body });

    this.submitting++;
    this.mostAtOnce = Math.max(this.mostAtOnce, this.submitting);
    await new Promise((resolve) => setImmediate(resolve));
    this.submitting--;

    if (this.refuse) {
      return { type: "form", flow_id: flowId, step_id: flow.kind, errors: this.refuse };
    }

    const group = this.entries.get(flow.entryId);
    if (group) group.options = body;
    const hiddenBy = body.hide_members === true ? "integration" : null;
    for (const member of (body.entities as string[]) ?? []) this.setHidden(member, hiddenBy);
    this.flows.delete(flowId);
    return { type: "create_entry", flow_id: flowId, result: true };
  }

  closeOptions(flowId: string): Promise<void> {
    this.closed.push(flowId);
    this.flows.delete(flowId);
    return Promise.resolve();
  }

  deleteEntry(entryId: string): Promise<void> {
    const group = this.entries.get(entryId);
    this.deleted.push(entryId);
    this.entries.delete(entryId);
    if (group?.options.hide_members === true) {
      for (const member of group.options.entities as string[]) {
        if (this.hiddenBy(member) === "integration") this.setHidden(member, null);
      }
    }
    this.registryEntries = this.registryEntries.filter(
      (entry) => entry.config_entry_id !== entryId,
    );
    return Promise.resolve();
  }

  groupEntries(): Promise<GroupEntry[]> {
    return Promise.resolve(
      [...this.entries].map(([entryId, group]) => ({ entryId, title: group.title })),
    );
  }

  registry(): Promise<HaEntityRegistryEntry[]> {
    return Promise.resolve(structuredClone(this.registryEntries));
  }

  states(): Promise<HaState[]> {
    return Promise.resolve(structuredClone(this.stateList));
  }

  setHiddenBy({ entityId, hiddenBy }: SetHiddenByOptions): Promise<void> {
    this.setHidden(entityId, hiddenBy);
    return Promise.resolve();
  }

  haVersion(): Promise<string> {
    return Promise.resolve("2026.12.0");
  }

  /** Every dialog opened was closed or finished. */
  get openFlows(): number {
    return this.flows.size;
  }
}

const LIGHTS = ["light.eins", "light.zwei", "light.drei"];

function setup(entityIds: string[] = LIGHTS) {
  const ha = new FakeGroups(entityIds);
  const assign = jest.fn().mockResolvedValue(undefined);
  const cleanUp = jest.fn().mockResolvedValue(undefined);
  const categories = { assign, cleanUp } as unknown as CategoriesService;
  const overlay = {
    data: { ...structuredClone(EMPTY_OVERLAY), favorites: ["light.flur"] },
    read: () => Promise.resolve(structuredClone(overlay.data)),
    update: (change: (current: Overlay) => Overlay) => {
      overlay.data = change(structuredClone(overlay.data));
      return Promise.resolve(overlay.data);
    },
  };
  const service = new GroupHelpersService(ha, categories, overlay, () => Promise.resolve());

  return { ha, service, assign, cleanUp, overlay };
}

/** The message ID of a refused request. */
async function messageOf(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    if (error instanceof BadRequestException || error instanceof NotFoundException) {
      return (error.getResponse() as { message: string }).message;
    }
    throw error;
  }
  throw new Error("not refused");
}

/** The params of a refused request's message. */
async function paramsOf(work: Promise<unknown>): Promise<Record<string, unknown>> {
  try {
    await work;
  } catch (error) {
    if (error instanceof BadRequestException) {
      const response = error.getResponse() as { params: Record<string, unknown> };
      return response.params;
    }
    throw error;
  }
  throw new Error("not refused");
}

describe("GroupHelpersService", () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  describe("kinds", () => {
    it("offers the kinds this HA offers and closes the dialog again", async () => {
      const { ha, service } = setup();

      await expect(service.kinds()).resolves.toEqual(KINDS);
      expect(ha.openFlows).toBe(0);
    });

    it("reads the types of a sensor group from HA's form and closes the dialog again", async () => {
      const { ha, service } = setup();

      await expect(service.sensorTypes()).resolves.toEqual(["sum", "mean"]);
      expect(ha.openFlows).toBe(0);
    });
  });

  describe("checks", () => {
    it("reads a group helper's settings and names the members HA does not have", async () => {
      const { ha, service } = setup();
      ha.addGroup("light.flur", { entities: ["light.eins", "light.weg"], all: true });

      await expect(service.settings("light.flur")).resolves.toEqual({
        kind: "light",
        settings: { members: ["light.eins", "light.weg"], hideMembers: false, all: true },
        missing: ["light.weg"],
      });
      expect(ha.openFlows).toBe(0);
    });

    it("knows only entities HA has", async () => {
      const { service } = setup();

      expect(await messageOf(service.settings("light.nirgends"))).toBe("ENTRY_NOT_FOUND");
      expect(await messageOf(service.settings("../x"))).toBe("ENTRY_NOT_FOUND");
    });

    it("touches nothing but a config entry of the integration 'group' that belongs to the entity", async () => {
      const { ha, service } = setup();
      const entryId = ha.addGroup("light.flur", { entities: [] });
      // Another integration's entity that names the group's entry
      ha.addEntity("light.fremd", {
        platform: "template",
        config_entry_id: entryId,
        unique_id: entryId,
      });
      // A group entity whose unique ID is not its entry
      ha.addEntity("light.anders", { platform: "group", config_entry_id: entryId, unique_id: "x" });
      // A group entity of an entry that is none of the integration 'group'
      ha.addEntity("light.yaml", {
        platform: "group",
        config_entry_id: "01JDXQ2V3W4X5Y6Z7A8B9C9999",
        unique_id: "01JDXQ2V3W4X5Y6Z7A8B9C9999",
      });

      for (const entityId of ["light.fremd", "light.anders", "light.yaml", "light.eins"]) {
        expect(await messageOf(service.settings(entityId))).toBe("HELPER_NOT_EDITABLE");
        expect(await messageOf(service.delete(entityId))).toBe("HELPER_NOT_EDITABLE");
      }
      expect(ha.deleted).toEqual([]);
    });

    it("refuses when HA answers for another entry or kind, and closes the dialog", async () => {
      const { ha, service } = setup();
      ha.addGroup("light.flur", { entities: [] });

      ha.openAnswer = (step) => ({ ...step, handler: entryIdOf(99) });
      expect(await messageOf(service.settings("light.flur"))).toBe("HELPER_NOT_EDITABLE");
      ha.openAnswer = (step) => ({ ...step, step_id: "switch" });
      expect(await messageOf(service.settings("light.flur"))).toBe("HELPER_NOT_EDITABLE");
      ha.openAnswer = (step) => ({ ...step, flow_id: "../../entry" });
      await expect(service.settings("light.flur")).rejects.toThrow("no flow ID");
      expect(ha.closed).toHaveLength(2);
    });

    it("takes a group deleted meanwhile as gone", async () => {
      const { ha, service } = setup();
      const entryId = ha.addGroup("light.flur", { entities: [] });
      const groupEntries = ha.groupEntries.bind(ha);
      // Deleted between the check and opening its dialog
      jest.spyOn(ha, "groupEntries").mockImplementationOnce(async () => {
        const entries = await groupEntries();
        ha.entries.delete(entryId);
        return entries;
      });

      expect(await messageOf(service.settings("light.flur"))).toBe("ENTRY_NOT_FOUND");
    });
  });

  describe("create", () => {
    it("creates the group empty, then sets everything, and sorts it into the folder", async () => {
      const { ha, service, assign } = setup();

      const result = await service.create({
        name: "Flur",
        kind: "light",
        settings: { members: ["light.eins", "light.zwei"], hideMembers: true, all: true },
        categoryPath: "Haus",
      });

      expect(result).toEqual({ entityId: "light.flur" });
      expect(ha.sent).toEqual([
        { step: "create", body: { next_step_id: "light" } },
        { step: "create", body: { name: "Flur", entities: [], hide_members: false } },
        {
          step: "options",
          body: { entities: ["light.eins", "light.zwei"], hide_members: true, all: true },
        },
      ]);
      expect(ha.hiddenBy("light.eins")).toBe("integration");
      expect(assign).toHaveBeenCalledWith({
        entityId: "light.flur",
        scope: "helpers",
        currentCategoryId: null,
        targetPath: "Haus",
      });
      expect(ha.openFlows).toBe(0);
    });

    it("refuses a kind HA does not offer before it opens anything", async () => {
      const { ha, service } = setup();

      for (const kind of ["template", "__proto__", "light/../x"]) {
        expect(await messageOf(service.create({ name: "X", kind, settings: {} }))).toBe(
          "GROUP_KIND_UNKNOWN",
        );
      }
      expect(ha.sent).toEqual([]);
    });

    it("deletes the new group again when its settings are refused", async () => {
      const { ha, service } = setup();

      const message = await messageOf(
        service.create({
          name: "Flur",
          kind: "light",
          settings: { members: ["light.eins", "switch.fremd"], hideMembers: false },
        }),
      );

      expect(message).toBe("GROUP_MEMBER_KIND");
      expect(ha.entries.size).toBe(0);
      expect(ha.deleted).toHaveLength(1);
      expect(ha.openFlows).toBe(0);
    });

    it("needs the kind of sum for a sensor group and closes the dialog without it", async () => {
      const { ha, service } = setup(["sensor.a"]);

      expect(
        await messageOf(
          service.create({ name: "Strom", kind: "sensor", settings: { members: ["sensor.a"] } }),
        ),
      ).toBe("HELPER_SETTINGS_INVALID");
      expect(ha.entries.size).toBe(0);
      expect(ha.openFlows).toBe(0);
    });

    it("refuses an empty name", async () => {
      const { ha, service } = setup();

      expect(await messageOf(service.create({ name: "  ", kind: "light", settings: {} }))).toBe(
        "HELPER_SETTINGS_INVALID",
      );
      expect(ha.sent).toEqual([]);
    });
  });

  describe("update", () => {
    it("saves nothing when nothing changed: every save shows the members again", async () => {
      const { ha, service } = setup();
      ha.addGroup("light.flur", { entities: ["light.eins"], all: false });

      await service.update({ entityId: "light.flur", settings: { members: ["light.eins"] } });

      expect(ha.sent).toEqual([]);
      expect(ha.openFlows).toBe(0);
    });

    it("sends every field, also those left out, and never what the client adds", async () => {
      const { ha, service } = setup();
      ha.addGroup("light.flur", { entities: ["light.eins"], all: true });

      const view = await service.update({
        entityId: "light.flur",
        settings: {
          members: ["light.eins", "light.zwei"],
          entry_id: entryIdOf(7),
          group_type: "switch",
        },
      });

      expect(ha.sent).toEqual([
        {
          step: "options",
          body: { entities: ["light.eins", "light.zwei"], hide_members: false, all: true },
        },
      ]);
      expect(view.settings.members).toEqual(["light.eins", "light.zwei"]);
    });

    it("refuses a group in itself, also through other groups, and saves nothing", async () => {
      const { ha, service } = setup();
      ha.addGroup("light.flur", { entities: ["light.eins"] });
      ha.addGroup("light.oben", { entities: ["light.flur"] });

      const work = service.update({
        entityId: "light.flur",
        settings: { members: ["light.oben"] },
      });

      expect(await paramsOf(work)).toEqual({ path: "light.flur → light.oben → light.flur" });
      expect(
        await messageOf(
          service.update({ entityId: "light.flur", settings: { members: ["light.flur"] } }),
        ),
      ).toBe("GROUP_CONTAINS_ITSELF");
      expect(ha.sent).toEqual([]);
      expect(ha.openFlows).toBe(0);
    });

    it("finds the way through a YAML group too, which only its state lists", async () => {
      const { ha, service } = setup();
      ha.addGroup("light.flur", { entities: ["light.eins"] });
      ha.stateList.push({
        entity_id: "light.yaml",
        state: "on",
        attributes: { entity_id: ["light.flur"] },
      });

      expect(
        await messageOf(
          service.update({ entityId: "light.flur", settings: { members: ["light.yaml"] } }),
        ),
      ).toBe("GROUP_CONTAINS_ITSELF");
    });

    it("allows the same member twice over two ways", async () => {
      const { ha, service } = setup();
      ha.addGroup("light.links", { entities: ["light.eins"] });
      ha.addGroup("light.rechts", { entities: ["light.eins"] });
      ha.addGroup("light.alle", { entities: ["light.links"] });

      await service.update({
        entityId: "light.alle",
        settings: { members: ["light.links", "light.rechts"] },
      });

      expect(ha.sent).toHaveLength(1);
    });

    it("saves nothing while a group on the way cannot be read", async () => {
      const { ha, service } = setup();
      const other = ha.addGroup("light.oben", { entities: [] });
      ha.addGroup("light.flur", { entities: [] });
      const open = ha.openOptions.bind(ha);
      jest
        .spyOn(ha, "openOptions")
        .mockImplementation((entryId) =>
          entryId === other ? Promise.reject(new Error("timeout")) : open(entryId),
        );

      const work = service.update({
        entityId: "light.flur",
        settings: { members: ["light.oben"] },
      });

      expect(await paramsOf(work)).toEqual({ group: "light.oben" });
      expect(ha.sent).toEqual([]);

      // Not on the way: no reason to stop
      await service.update({ entityId: "light.flur", settings: { members: ["light.eins"] } });
      expect(ha.sent).toHaveLength(1);
    });

    it("passes HA's refusal on with the field it named and leaves no dialog open", async () => {
      const { ha, service } = setup();
      ha.addGroup("light.flur", { entities: [] });
      ha.refuse = { entities: "entity_not_found" };

      const work = service.update({
        entityId: "light.flur",
        settings: { members: ["light.eins"] },
      });

      expect(await paramsOf(work)).toEqual({ field: "entities" });
      expect(ha.openFlows).toBe(0);
    });

    it("writes one group after the other, never two at once", async () => {
      const { ha, service } = setup();
      ha.addGroup("light.flur", { entities: [] });
      ha.addGroup("light.oben", { entities: [] });

      await Promise.all([
        service.update({ entityId: "light.flur", settings: { members: ["light.eins"] } }),
        service.update({ entityId: "light.oben", settings: { members: ["light.zwei"] } }),
        service.update({ entityId: "light.flur", settings: { members: ["light.drei"] } }),
      ]);

      expect(ha.mostAtOnce).toBe(1);
      expect(ha.sent).toHaveLength(3);
    });

    it("keeps what a setting left out (also as undefined) has", async () => {
      const { ha, service } = setup();
      ha.addGroup("light.flur", { entities: ["light.eins"], all: false });

      await service.update({
        entityId: "light.flur",
        settings: { members: undefined, hideMembers: undefined, all: true },
      });

      expect(ha.sent).toEqual([
        { step: "options", body: { entities: ["light.eins"], hide_members: false, all: true } },
      ]);
    });

    it("goes on after a refused save", async () => {
      const { ha, service } = setup();
      ha.addGroup("light.flur", { entities: [] });

      const refused = service.update({
        entityId: "light.flur",
        settings: { members: ["light.weg"] },
      });
      const saved = service.update({
        entityId: "light.flur",
        settings: { members: ["light.eins"] },
      });

      expect(await messageOf(refused)).toBe("GROUP_MEMBER_MISSING");
      await expect(saved).resolves.toMatchObject({ settings: { members: ["light.eins"] } });
    });
  });

  describe("hidden members", () => {
    it("keeps members hidden that the user had hidden", async () => {
      const { ha, service } = setup();
      ha.addGroup("light.flur", { entities: ["light.eins"] });
      ha.setHidden("light.eins", "user");

      await service.update({
        entityId: "light.flur",
        settings: { members: ["light.eins", "light.zwei"] },
      });

      expect(ha.hiddenBy("light.eins")).toBe("user");
      expect(ha.hiddenBy("light.zwei")).toBeNull();
    });

    it("keeps a member hidden that another hiding group holds", async () => {
      const { ha, service } = setup();
      ha.addGroup("light.oben", { entities: ["light.eins"], hide_members: true });
      ha.addGroup("light.flur", { entities: ["light.eins"] });
      ha.setHidden("light.eins", "integration");

      await service.update({
        entityId: "light.flur",
        settings: { members: ["light.eins", "light.zwei"] },
      });

      expect(ha.hiddenBy("light.eins")).toBe("user");
    });

    it("shows members taken out of the group again only when asked to, and only its own", async () => {
      const { ha, service } = setup();
      ha.addGroup("light.flur", { entities: LIGHTS, hide_members: true });
      ha.addEntity("light.fremd");
      for (const entityId of [...LIGHTS, "light.fremd"]) ha.setHidden(entityId, "integration");

      await service.update({
        entityId: "light.flur",
        settings: { members: ["light.eins"] },
        showAgain: ["light.zwei", "light.fremd"],
      });

      expect(ha.hiddenBy("light.eins")).toBe("integration");
      expect(ha.hiddenBy("light.zwei")).toBeNull();
      expect(ha.hiddenBy("light.drei")).toBe("integration");
      expect(ha.hiddenBy("light.fremd")).toBe("integration");
    });

    it("shows the members again when 'hide members' is turned off", async () => {
      const { ha, service } = setup();
      ha.addGroup("light.flur", { entities: ["light.eins"], hide_members: true });
      ha.setHidden("light.eins", "integration");

      await service.update({ entityId: "light.flur", settings: { hideMembers: false } });

      expect(ha.hiddenBy("light.eins")).toBeNull();
    });
  });

  describe("rename a member", () => {
    /** HA's rename: registry and state move to the new ID, group helpers keep the old one. */
    function renameInHa(ha: FakeGroups, from: string, to: string): void {
      for (const entry of ha.registryEntries) if (entry.entity_id === from) entry.entity_id = to;
      for (const state of ha.stateList) if (state.entity_id === from) state.entity_id = to;
    }

    it("puts the new ID in the old one's place and keeps what was hidden", async () => {
      const { ha, service } = setup();
      ha.addGroup("light.flur", { entities: ["light.eins", "light.zwei"], hide_members: false });
      ha.setHidden("light.zwei", "user");
      renameInHa(ha, "light.eins", "light.vorne");

      const isRenamed = await service.renameMember({
        entityId: "light.flur",
        from: "light.eins",
        to: "light.vorne",
      });

      expect(isRenamed).toBe(true);
      expect(ha.sent).toEqual([
        {
          step: "options",
          body: { entities: ["light.vorne", "light.zwei"], hide_members: false, all: false },
        },
      ]);
      expect(ha.hiddenBy("light.zwei")).toBe("user");
      expect(ha.openFlows).toBe(0);
    });

    it("writes nothing into a group that does not name the old ID", async () => {
      const { ha, service } = setup();
      ha.addGroup("light.flur", { entities: ["light.zwei"] });

      await expect(
        service.renameMember({ entityId: "light.flur", from: "light.eins", to: "light.vorne" }),
      ).resolves.toBe(false);
      expect(ha.sent).toEqual([]);
    });

    it("tells group helpers from everything else", async () => {
      const { ha, service } = setup();
      ha.addGroup("light.flur", { entities: [] });
      ha.addEntity("light.yaml", { platform: "group" });

      expect(await service.isGroupHelper("light.flur")).toBe(true);
      expect(await service.isGroupHelper("light.yaml")).toBe(false);
      expect(await service.isGroupHelper("light.eins")).toBe(false);
      expect(await service.isGroupHelper("light.nirgends")).toBe(false);
    });
  });

  describe("copy", () => {
    it("creates the same kind with the same settings, leaving out members HA does not have", async () => {
      const { ha, service, assign } = setup();
      ha.addGroup("light.flur", {
        entities: ["light.eins", "light.weg", "light.zwei"],
        hide_members: true,
        all: true,
      });

      const copy = await service.copy({
        entityId: "light.flur",
        name: "Flur2",
        categoryPath: "Haus",
      });

      expect(copy).toEqual({ entityId: "light.flur2", leftOutMembers: 1 });
      expect(ha.sent.slice(-1)).toEqual([
        {
          step: "options",
          body: { entities: ["light.eins", "light.zwei"], hide_members: true, all: true },
        },
      ]);
      expect(ha.entries.size).toBe(2);
      expect(assign).toHaveBeenCalledWith(
        expect.objectContaining({ entityId: "light.flur2", targetPath: "Haus" }),
      );
      expect(ha.openFlows).toBe(0);
    });

    it("copies only group helpers", async () => {
      const { ha, service } = setup();
      ha.addEntity("light.yaml", { platform: "group" });

      expect(await messageOf(service.copy({ entityId: "light.yaml", name: "X" }))).toBe(
        "HELPER_NOT_EDITABLE",
      );
      expect(ha.sent).toEqual([]);
    });
  });

  describe("delete", () => {
    it("deletes the entry, keeps members hidden by others, removes extras and the empty folder", async () => {
      const { ha, service, cleanUp, overlay } = setup();
      const entryId = ha.addGroup("light.flur", {
        entities: ["light.eins", "light.zwei"],
        hide_members: true,
      });
      ha.addGroup("light.oben", { entities: ["light.eins"], hide_members: true });
      ha.setHidden("light.eins", "integration");
      ha.setHidden("light.zwei", "integration");
      const flur = ha.registryEntries.find((entry) => entry.entity_id === "light.flur");
      if (flur) flur.categories = { helpers: "cat1" };

      await service.delete("light.flur");

      expect(ha.deleted).toEqual([entryId]);
      expect(ha.hiddenBy("light.eins")).toBe("user");
      expect(ha.hiddenBy("light.zwei")).toBeNull();
      expect(overlay.data.favorites).toEqual([]);
      expect(cleanUp).toHaveBeenCalledWith({ scope: "helpers", categoryId: "cat1" });
      expect(ha.openFlows).toBe(0);
    });
  });
});
