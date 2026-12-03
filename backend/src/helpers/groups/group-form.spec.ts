import {
  buildGroupCreate,
  buildGroupOptions,
  GroupSettingsError,
  groupSettingsOf,
  readGroupForm,
  type GroupForm,
} from "./group-form";

/** HA's options form of a light group, as `POST options/flow` answers it. */
const LIGHT_STEP = {
  type: "form",
  step_id: "light",
  data_schema: [
    {
      name: "entities",
      required: true,
      description: { suggested_value: ["light.a", "light.gone"] },
      selector: { entity: { domain: ["light"], multiple: true, reorder: true } },
    },
    {
      name: "hide_members",
      required: true,
      default: false,
      description: { suggested_value: false },
      selector: { boolean: {} },
    },
    {
      name: "all",
      required: true,
      default: false,
      description: { suggested_value: true },
      selector: { boolean: {} },
    },
  ],
};

const SENSOR_STEP = {
  type: "form",
  step_id: "sensor",
  data_schema: [
    {
      name: "entities",
      required: true,
      description: { suggested_value: ["sensor.t1"] },
      selector: { entity: { domain: ["sensor", "number", "input_number"], multiple: true } },
    },
    { name: "hide_members", required: true, default: false, selector: { boolean: {} } },
    { name: "ignore_non_numeric", optional: true, default: false, selector: { boolean: {} } },
    {
      name: "type",
      required: true,
      description: { suggested_value: "sum" },
      selector: { select: { options: ["last", "max", "mean", "sum"], translation_key: "type" } },
    },
  ],
};

const light = readGroupForm(LIGHT_STEP);
const sensor = readGroupForm(SENSOR_STEP);
const EXISTING = new Set(["light.a", "light.b", "light.c", "switch.s", "sensor.t1", "number.n"]);
const exists = (entityId: string): boolean => EXISTING.has(entityId);

describe("readGroupForm", () => {
  it("reads the kind and each field with what HA has stored", () => {
    expect(light.kind).toBe("light");
    expect(light.fields.map((field) => [field.name, field.suggested])).toEqual([
      ["entities", ["light.a", "light.gone"]],
      ["hide_members", false],
      ["all", true],
    ]);
    expect(sensor.fields.find((field) => field.name === "ignore_non_numeric")?.required).toBe(
      false,
    );
  });

  it("refuses what is no form of HA", () => {
    expect(() => readGroupForm({ type: "abort", reason: "x" })).toThrow();
    expect(() => readGroupForm({ type: "form", step_id: "light", data_schema: "x" })).toThrow();
    expect(() => readGroupForm({ type: "form", data_schema: [] })).toThrow();
  });
});

describe("groupSettingsOf", () => {
  it("reads the settings as stored, members in their order, missing ones too", () => {
    expect(groupSettingsOf({ form: light, haVersion: "2026.12.0" })).toEqual({
      members: ["light.a", "light.gone"],
      hideMembers: false,
      all: true,
    });
  });

  it("reads a missing 'ignore non-numeric' as HA takes it: yes up to 2026.11, no from 2026.12", () => {
    expect(groupSettingsOf({ form: sensor, haVersion: "2026.11.3" })).toMatchObject({
      type: "sum",
      ignoreNonNumeric: true,
    });
    expect(groupSettingsOf({ form: sensor, haVersion: "2026.12.0b6" })).toMatchObject({
      ignoreNonNumeric: false,
    });
    expect(groupSettingsOf({ form: sensor, haVersion: "2025.8.0" }).ignoreNonNumeric).toBe(true);
  });
});

describe("buildGroupOptions", () => {
  const build = (form: GroupForm, settings: Record<string, unknown>) =>
    buildGroupOptions({ form, settings, exists });

  it("sends every field of the form, each built from the settings", () => {
    expect(
      build(light, { members: ["light.b", "light.a"], hideMembers: true, all: false }),
    ).toEqual({
      entities: ["light.b", "light.a"],
      hide_members: true,
      all: false,
    });
    expect(
      build(sensor, {
        members: ["number.n"],
        hideMembers: false,
        type: "mean",
        ignoreNonNumeric: true,
      }),
    ).toEqual({
      entities: ["number.n"],
      hide_members: false,
      ignore_non_numeric: true,
      type: "mean",
    });
  });

  it("drops doubles and keeps the order", () => {
    expect(
      build(light, { members: ["light.b", "light.a", "light.b"], hideMembers: false, all: true })
        .entities,
    ).toEqual(["light.b", "light.a"]);
  });

  it("keeps a member that is gone, if it was stored before; a new one must exist", () => {
    expect(
      build(light, { members: ["light.gone"], hideMembers: false, all: true }).entities,
    ).toEqual(["light.gone"]);
    expect(() => build(light, { members: ["light.never"], hideMembers: false, all: true })).toThrow(
      new GroupSettingsError({ field: "members", reason: "missing", value: "light.never" }),
    );
  });

  it("refuses members of another kind, IDs that are none, too many, and no list", () => {
    const refused = (members: unknown, reason: string) =>
      expect(() => build(light, { members, hideMembers: false, all: true })).toThrow(
        expect.objectContaining({ field: "members", reason }) as Error,
      );

    refused(["switch.s"], "kind");
    refused(["Light.A"], "format");
    refused(["light.a; rm -rf"], "format");
    refused("light.a", "format");
    refused(
      Array.from({ length: 501 }, (_, index) => `light.l${index}`),
      "tooMany",
    );
  });

  it("takes yes and no only as true and false, and a kind of sum only from HA's list", () => {
    expect(() => build(light, { members: ["light.a"], hideMembers: "yes", all: true })).toThrow(
      expect.objectContaining({ field: "hideMembers", reason: "format" }) as Error,
    );
    expect(() =>
      build(sensor, {
        members: ["sensor.t1"],
        hideMembers: false,
        type: "median",
        ignoreNonNumeric: false,
      }),
    ).toThrow(expect.objectContaining({ field: "type", reason: "format" }) as Error);
  });

  it("sends a field it does not know as HA has it, and refuses one it cannot fill", () => {
    const withExtra = readGroupForm({
      ...LIGHT_STEP,
      data_schema: [
        ...LIGHT_STEP.data_schema,
        {
          name: "new_thing",
          required: false,
          description: { suggested_value: 5 },
          selector: { number: {} },
        },
      ],
    });
    expect(
      build(withExtra, { members: ["light.a"], hideMembers: false, all: true }).new_thing,
    ).toBe(5);

    const withRequired = readGroupForm({
      ...LIGHT_STEP,
      data_schema: [
        ...LIGHT_STEP.data_schema,
        { name: "needed", required: true, selector: { text: {} } },
      ],
    });
    expect(() =>
      build(withRequired, { members: ["light.a"], hideMembers: false, all: true }),
    ).toThrow(expect.objectContaining({ field: "needed", reason: "onlyInHa" }) as Error);
  });

  it("never sends what the client adds on its own: the kind, the name, an entry", () => {
    const sent = build(light, {
      members: ["light.a"],
      hideMembers: false,
      all: true,
      group_type: "switch",
      name: "x",
      entry_id: "y",
    });

    expect(Object.keys(sent)).toEqual(["entities", "hide_members", "all"]);
  });
});

describe("buildGroupCreate", () => {
  /** HA's form for a new sensor group, as `POST flow/{id}` with the kind answers it. */
  const SENSOR_CREATE = readGroupForm({
    type: "form",
    step_id: "sensor",
    data_schema: [
      { name: "name", required: true, selector: { text: {} } },
      {
        name: "entities",
        required: true,
        selector: { entity: { domain: ["sensor"], multiple: true } },
      },
      { name: "hide_members", required: true, default: false, selector: { boolean: {} } },
      { name: "type", required: true, selector: { select: { options: ["sum", "mean"] } } },
    ],
  });

  it("creates the group empty first: the name, no members, nothing hidden, the kind of sum", () => {
    expect(
      buildGroupCreate({ form: SENSOR_CREATE, name: "Strom", settings: { type: "mean" } }),
    ).toEqual({
      name: "Strom",
      entities: [],
      hide_members: false,
      type: "mean",
    });
  });

  it("refuses a kind of sum HA does not offer, and a field it cannot fill", () => {
    expect(() =>
      buildGroupCreate({ form: SENSOR_CREATE, name: "Strom", settings: { type: "x" } }),
    ).toThrow(expect.objectContaining({ field: "type", reason: "format" }) as Error);
    expect(() => buildGroupCreate({ form: SENSOR_CREATE, name: "Strom", settings: {} })).toThrow(
      expect.objectContaining({ field: "type", reason: "format" }) as Error,
    );
    const withRequired = readGroupForm({
      type: "form",
      step_id: "light",
      data_schema: [
        { name: "name", required: true },
        { name: "needed", required: true },
      ],
    });
    expect(() => buildGroupCreate({ form: withRequired, name: "A", settings: {} })).toThrow(
      expect.objectContaining({ field: "needed", reason: "onlyInHa" }) as Error,
    );
  });

  it("leaves out what has a default; the second step sets it", () => {
    const light = readGroupForm({
      type: "form",
      step_id: "light",
      data_schema: [
        { name: "name", required: true },
        { name: "entities", required: true },
        { name: "hide_members", required: true, default: false },
        { name: "all", required: true, default: false },
      ],
    });

    expect(buildGroupCreate({ form: light, name: "Flur", settings: { all: true } })).toEqual({
      name: "Flur",
      entities: [],
      hide_members: false,
    });
  });
});
