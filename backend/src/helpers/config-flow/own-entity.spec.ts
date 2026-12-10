import { ownEntryIdOf } from "./own-entity";

const isKind = (domain: string): boolean => domain === "sensor";
const base = {
  entity_id: "sensor.pv",
  platform: "template",
  config_entry_id: "tpl",
  unique_id: "tpl",
};
const check = (changes: Partial<typeof base> | { config_entry_id: null }) =>
  ownEntryIdOf({
    registryEntry: { ...base, ...changes },
    platform: "template",
    entryIds: new Set(["tpl"]),
    isKind,
  });

describe("ownEntryIdOf (review 0.17, R2-F4)", () => {
  it("gives the entry of the helper's own entity", () => {
    expect(check({})).toBe("tpl");
  });

  it("refuses another platform, another unique ID, an unknown entry and another kind", () => {
    expect(check({ platform: "group" })).toBeNull();
    expect(check({ unique_id: "other" })).toBeNull();
    expect(check({ config_entry_id: "gone", unique_id: "gone" })).toBeNull();
    expect(check({ config_entry_id: null })).toBeNull();
    expect(check({ entity_id: "weather.pv" })).toBeNull();
  });
});
