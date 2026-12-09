import type { HaEntityRegistryEntry } from "../../ha/ha.types";
import {
  buildSwitchAsCreate,
  readSwitchAsForm,
  switchAsKindOf,
  switchAsLinkOf,
  SwitchAsFormError,
} from "./switch-as-form";

const FLOW = "01JDXQ2V3W4X5Y6Z7A8B9C0D1E";

function formStep({
  options = ["cover", "fan", "light", "lock", "siren", "valve"],
  withInvert = true,
  stepId = "user",
}: { options?: unknown[]; withInvert?: boolean; stepId?: string } = {}) {
  return {
    type: "form",
    flow_id: FLOW,
    handler: "switch_as_x",
    step_id: stepId,
    data_schema: [
      { name: "entity_id", required: true, selector: { entity: { domain: "switch" } } },
      ...(withInvert ? [{ name: "invert", default: false, selector: { boolean: {} } }] : []),
      { name: "target_domain", required: true, selector: { select: { options } } },
    ],
  };
}

function registryEntry(options: HaEntityRegistryEntry["options"]): HaEntityRegistryEntry {
  return {
    entity_id: "light.outlet_1",
    unique_id: FLOW,
    name: null,
    original_name: "Outlet 1",
    icon: null,
    platform: "switch_as_x",
    config_entry_id: FLOW,
    categories: {},
    labels: [],
    area_id: null,
    disabled_by: null,
    hidden_by: null,
    options,
  };
}

describe("switch-as-form", () => {
  it("reads the offered kinds in HomeAce's order, plain or as { value, label }", () => {
    expect(readSwitchAsForm(formStep())).toEqual({
      kinds: ["light", "cover", "fan", "lock", "siren", "valve"],
      hasInvert: true,
    });
    expect(
      readSwitchAsForm(
        formStep({
          options: [{ value: "light", label: "Light" }, { value: "climate" }],
          withInvert: false,
        }),
      ),
    ).toEqual({ kinds: ["light"], hasInvert: false });
  });

  it("refuses an answer that is not HA's form of this dialog", () => {
    expect(() => readSwitchAsForm(formStep({ stepId: "init" }))).toThrow(SwitchAsFormError);
    expect(() => readSwitchAsForm({ type: "menu", step_id: "user" })).toThrow(SwitchAsFormError);
    expect(() => readSwitchAsForm({ ...formStep(), data_schema: [] })).toThrow(SwitchAsFormError);
  });

  it("builds a fresh answer from the three known fields only", () => {
    const form = readSwitchAsForm(formStep());

    expect(
      buildSwitchAsCreate({ form, switchId: "switch.outlet_1", kind: "valve", invert: true }),
    ).toEqual({ entity_id: "switch.outlet_1", target_domain: "valve", invert: true });
    expect(
      buildSwitchAsCreate({
        form: { kinds: ["light"], hasInvert: false },
        switchId: "switch.outlet_1",
        kind: "light",
        invert: false,
      }),
    ).toEqual({ entity_id: "switch.outlet_1", target_domain: "light" });
  });

  it("refuses a kind this HA does not offer and invert where HA does not use it", () => {
    const form = { kinds: ["light" as const], hasInvert: true };
    const build = (kind: "light" | "cover", invert: boolean) => () =>
      buildSwitchAsCreate({ form, switchId: "switch.a", kind, invert });

    const reasonOf = (work: () => unknown): string | null => {
      try {
        work();
        return null;
      } catch (error) {
        return error instanceof SwitchAsFormError ? error.reason : "other";
      }
    };

    expect(reasonOf(build("cover", false))).toBe("kind");
    expect(reasonOf(build("light", true))).toBe("invert");
  });

  it("reads only the switch and invert from the registry options", () => {
    const link = switchAsLinkOf(
      registryEntry({
        switch_as_x: { entity_id: "switch.outlet_1", invert: true },
        lock: { default_code: "1234" },
      }),
    );

    expect(link).toEqual({ switchId: "switch.outlet_1", invert: true });
    expect(JSON.stringify(link)).not.toContain("1234");
    expect(switchAsLinkOf(registryEntry({ switch_as_x: { entity_id: "light.x" } }))).toBeNull();
    expect(switchAsLinkOf({ ...registryEntry({}), platform: "group" })).toBeNull();
  });

  it("knows the kind from the entity ID", () => {
    expect(switchAsKindOf("cover.outlet_1")).toBe("cover");
    expect(switchAsKindOf("climate.outlet_1")).toBeNull();
  });
});
