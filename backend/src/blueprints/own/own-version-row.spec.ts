import { OWN_VERSION_SOURCE, type OwnVersion } from "./own-history";
import { versionRow } from "./own-version-row";

const AT = "2026-12-20T14:43:00.000Z";
const recipe = {} as unknown as OwnVersion["recipe"];
const where = { path: "homeace/bad.yaml", users: [] };

describe("versionRow (Fund 119)", () => {
  it("shows the time of a version saved in this app", () => {
    const row = versionRow({ number: 2, at: AT, note: "", recipe }, where);
    expect(row.isTimeUnknown).toBeUndefined();
    expect(row.at).toBe(AT);
  });

  it("marks a version built from a file in HA", () => {
    const row = versionRow({ number: 6, at: AT, note: "", recipe, isTimeUnknown: true }, where);
    expect(row.isTimeUnknown).toBe(true);
  });

  it("marks an outside version kept before 0.17.3, which has no flag in the file", () => {
    const old: OwnVersion = {
      number: 5,
      at: AT,
      note: "",
      recipe,
      source: OWN_VERSION_SOURCE.outside,
    };
    const row = versionRow(old, where);
    expect(row.isTimeUnknown).toBe(true);
    expect(row.source).toBe(OWN_VERSION_SOURCE.outside);
  });
});
