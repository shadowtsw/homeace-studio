import { haPageOf } from "./ha-page";

const registered = (platform: string, uniqueId: string) => ({
  platform,
  unique_id: uniqueId,
});

describe("haPageOf", () => {
  it("leads to HA's editor for what HA can edit", () => {
    const pages = [
      haPageOf({
        entityId: "automation.light",
        kind: "automation",
        registryEntry: registered("automation", "1796044473927"),
      }),
      haPageOf({
        entityId: "script.night",
        kind: "script",
        registryEntry: registered("script", "good_night"),
      }),
      haPageOf({
        entityId: "scene.evening",
        kind: "scene",
        registryEntry: registered("homeassistant", "17"),
      }),
    ];

    expect(pages).toEqual([
      "/config/automation/edit/1796044473927",
      "/config/script/edit/good_night",
      "/config/scene/edit/17",
    ]);
  });

  it("only shows an automation or script that has no id of its own (YAML)", () => {
    expect(haPageOf({ entityId: "automation.old", kind: "automation", registryEntry: null })).toBe(
      "/config/automation/show/automation.old",
    );
    expect(haPageOf({ entityId: "script.old", kind: "script", registryEntry: null })).toBe(
      "/config/script/show/script.old",
    );
    // An automation entity another integration brought
    expect(
      haPageOf({
        entityId: "automation.other",
        kind: "automation",
        registryEntry: registered("someone_else", "17"),
      }),
    ).toBe("/config/automation/show/automation.other");
  });

  it("has no page for helpers, for scenes of integrations and for scenes without an id", () => {
    expect(
      haPageOf({
        entityId: "input_boolean.guests",
        kind: "helper",
        registryEntry: registered("input_boolean", "guests"),
      }),
    ).toBeNull();
    expect(
      haPageOf({
        entityId: "utility_meter.water",
        kind: "helper",
        registryEntry: registered("utility_meter", "01JABCDEF"),
      }),
    ).toBeNull();
    expect(
      haPageOf({
        entityId: "scene.hue",
        kind: "scene",
        registryEntry: registered("hue", "17"),
      }),
    ).toBeNull();
    expect(haPageOf({ entityId: "scene.old", kind: "scene", registryEntry: null })).toBeNull();
  });

  it("escapes ids, so none of them can lead anywhere else", () => {
    expect(
      haPageOf({
        entityId: "automation.odd",
        kind: "automation",
        registryEntry: registered("automation", "../../evil?x=1#y"),
      }),
    ).toBe("/config/automation/edit/..%2F..%2Fevil%3Fx%3D1%23y");
  });
});
