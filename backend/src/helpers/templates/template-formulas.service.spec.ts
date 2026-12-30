import { Logger } from "@nestjs/common";

import type { HaEntityRegistryEntry } from "../../ha/ha.types";
import type { ConfigEntryOf, FlowStep } from "../config-flow/ha-config-flows";
import { READ_BUDGET_MS, TemplateFormulasService } from "./template-formulas.service";

const LIGHT_NOTICE = "binary_sensor.light_notice";
const FORMULA = "{{ states('sensor.total') | float < states('input_number.limit') | float }}";

const entryIdOf = (entityId: string): string =>
  entityId
    .replace(/[^a-z]/g, "")
    .padEnd(26, "0")
    .slice(0, 26);

const registered = (
  entityId: string,
  changes: Partial<HaEntityRegistryEntry> = {},
): HaEntityRegistryEntry =>
  ({
    entity_id: entityId,
    platform: "template",
    unique_id: entryIdOf(entityId),
    config_entry_id: entryIdOf(entityId),
    disabled_by: null,
    ...changes,
  }) as HaEntityRegistryEntry;

const field = (name: string, value?: unknown): Record<string, unknown> => ({
  name,
  selector: { template: {} },
  ...(value === undefined ? {} : { description: { suggested_value: value } }),
});

/** HA's dialogs for template helpers, by entity ID, and what was asked of them. */
class DialogsStub {
  readonly opened: string[] = [];
  readonly open = new Set<string>();
  mostOpen = 0;
  /** Another answer than the form, for one helper. */
  readonly answers = new Map<string, () => Promise<FlowStep>>();
  entries: ConfigEntryOf[];

  constructor(private readonly schemas: Record<string, Record<string, unknown>[]>) {
    this.entries = Object.keys(schemas).map((entityId) => ({
      entryId: entryIdOf(entityId),
      title: entityId,
      modifiedAt: 1,
    }));
  }

  templateEntries = (): Promise<ConfigEntryOf[]> => Promise.resolve(this.entries);

  openOptions = async (entryId: string): Promise<FlowStep> => {
    const entityId = Object.keys(this.schemas).find((id) => entryIdOf(id) === entryId) ?? "";
    this.opened.push(entityId);
    const flowId = entryId.toUpperCase();
    this.open.add(flowId);
    this.mostOpen = Math.max(this.mostOpen, this.open.size);
    await Promise.resolve();
    const answer = this.answers.get(entityId);
    if (answer) return answer();

    return this.formOf(entityId);
  };

  closeOptions = (flowId: string): Promise<void> => {
    this.open.delete(flowId);
    return Promise.resolve();
  };

  formOf(entityId: string): FlowStep {
    const entryId = entryIdOf(entityId);
    return {
      type: "form",
      flow_id: entryId.toUpperCase(),
      handler: entryId,
      step_id: entityId.split(".")[0],
      data_schema: this.schemas[entityId],
    };
  }
}

function setup(schemas: Record<string, Record<string, unknown>[]>) {
  const dialogs = new DialogsStub(schemas);
  const registry = Object.keys(schemas).map((id) => registered(id));
  return { dialogs, registry, service: new TemplateFormulasService(dialogs) };
}

describe("TemplateFormulasService", () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  it("reads templates, actions and the fields of a section, and closes the dialog", async () => {
    const press = [{ action: "light.turn_on", target: { entity_id: "light.path" } }];
    const { dialogs, registry, service } = setup({
      [LIGHT_NOTICE]: [
        field("state", FORMULA),
        field("device_class"),
        {
          name: "additional_options",
          type: "expandable",
          schema: [field("availability", "{{ has_value('sensor.total') }}")],
        },
      ],
      "button.path": [field("press", press)],
    });

    const { stored, failed } = await service.of(registry);

    expect(stored.get(LIGHT_NOTICE)).toEqual([FORMULA, "{{ has_value('sensor.total') }}"]);
    expect(stored.get("button.path")).toEqual([press]);
    expect(failed).toEqual([]);
    expect(dialogs.open.size).toBe(0);
  });

  it("reads each helper once, and again only when HA says it changed", async () => {
    const { dialogs, registry, service } = setup({
      [LIGHT_NOTICE]: [field("state", FORMULA)],
      "sensor.other": [field("state", "{{ 1 }}")],
    });

    await Promise.all([service.of(registry), service.of(registry)]);
    await service.of(registry);
    expect(dialogs.opened).toEqual([LIGHT_NOTICE, "sensor.other"]);

    dialogs.entries = dialogs.entries.map((entry) =>
      entry.title === LIGHT_NOTICE ? { ...entry, modifiedAt: 2 } : entry,
    );
    await service.of(registry);
    expect(dialogs.opened).toEqual([LIGHT_NOTICE, "sensor.other", LIGHT_NOTICE]);
  });

  it("does not keep a read when HA does not say when the helper changed", async () => {
    const { dialogs, registry, service } = setup({ [LIGHT_NOTICE]: [field("state", FORMULA)] });
    dialogs.entries = dialogs.entries.map(({ entryId, title }) => ({ entryId, title }));

    await service.of(registry);
    await service.of(registry);

    expect(dialogs.opened).toHaveLength(2);
  });

  it("names a helper HA does not hand out as failed, and asks again the next time", async () => {
    const { dialogs, registry, service } = setup({
      [LIGHT_NOTICE]: [field("state", FORMULA)],
      "sensor.other": [field("state", "{{ 1 }}")],
    });
    dialogs.answers.set(LIGHT_NOTICE, () => Promise.reject(new Error("500")));

    const first = await service.of(registry);
    expect(first.failed).toEqual([LIGHT_NOTICE]);
    expect([...first.stored.keys()]).toEqual(["sensor.other"]);

    dialogs.answers.clear();
    expect((await service.of(registry)).failed).toEqual([]);
  });

  it("takes no answer for another helper, and closes that dialog too", async () => {
    const { dialogs, registry, service } = setup({ [LIGHT_NOTICE]: [field("state", FORMULA)] });
    const wrong = { ...dialogs.formOf(LIGHT_NOTICE), step_id: "sensor" };
    dialogs.answers.set(LIGHT_NOTICE, () => Promise.resolve(wrong));

    expect((await service.of(registry)).failed).toEqual([LIGHT_NOTICE]);
    expect(dialogs.open.size).toBe(0);
  });

  it("names every template helper as failed when HA does not list them", async () => {
    const { dialogs, registry, service } = setup({ [LIGHT_NOTICE]: [field("state", FORMULA)] });
    dialogs.templateEntries = () => Promise.reject(new Error("gone"));

    expect((await service.of(registry)).failed).toEqual([LIGHT_NOTICE]);
  });

  it("asks nothing for template entities from YAML, whose formulas HA hands out nowhere", async () => {
    const { dialogs, service } = setup({});
    const fromYaml = registered("sensor.from_yaml", { config_entry_id: null });

    expect(await service.of([fromYaml])).toEqual({ stored: new Map(), failed: [] });
    expect(dialogs.opened).toEqual([]);
  });

  it("has only a few dialogs open at the same time", async () => {
    const letters = [..."abcdefghijkl"];
    const { dialogs, registry, service } = setup(
      Object.fromEntries(letters.map((letter) => [`sensor.${letter}`, [field("state", FORMULA)]])),
    );

    expect((await service.of(registry)).stored.size).toBe(letters.length);
    expect(dialogs.mostOpen).toBe(4);
  });

  describe("with a helper HA takes long for", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it("answers without it once the time is up, and has it for the next question", async () => {
      const { dialogs, registry, service } = setup({
        [LIGHT_NOTICE]: [field("state", FORMULA)],
        "sensor.other": [field("state", "{{ 1 }}")],
      });
      let answer: (step: FlowStep) => void = () => undefined;
      const late = new Promise<FlowStep>((resolve) => (answer = resolve));
      dialogs.answers.set(LIGHT_NOTICE, () => late);

      const asked = service.of(registry);
      await jest.advanceTimersByTimeAsync(READ_BUDGET_MS);
      const first = await asked;
      expect(first.failed).toEqual([LIGHT_NOTICE]);

      answer(dialogs.formOf(LIGHT_NOTICE));
      const second = await service.of(registry);
      expect(second.stored.get(LIGHT_NOTICE)).toEqual([FORMULA]);
      expect(dialogs.opened).toEqual([LIGHT_NOTICE, "sensor.other"]);
      // The answer given before stays as it was
      expect(first.stored.has(LIGHT_NOTICE)).toBe(false);
    });
  });
});
