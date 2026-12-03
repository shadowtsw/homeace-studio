import { hiddenRepairs, type HiddenBy } from "./group-hidden";

const map = (values: Record<string, HiddenBy>) => new Map(Object.entries(values));

describe("hiddenRepairs", () => {
  it("hides again what the user had hidden, whatever HA did to it", () => {
    const repairs = hiddenRepairs({
      before: map({ "light.eins": null, "light.zwei": "user", "light.drei": "user" }),
      after: map({ "light.eins": null, "light.zwei": null, "light.drei": "integration" }),
      hidBefore: false,
      hiddenByOthers: new Set(),
    });

    expect(repairs).toEqual([
      { entityId: "light.zwei", hiddenBy: "user" },
      { entityId: "light.drei", hiddenBy: "user" },
    ]);
  });

  it("keeps hidden what its own integration had hidden, when the group hid nothing", () => {
    // HA lets nobody set "integration" again; "user" keeps it hidden
    expect(
      hiddenRepairs({
        before: map({ "light.fremd": "integration" }),
        after: map({ "light.fremd": null }),
        hidBefore: false,
        hiddenByOthers: new Set(),
      }),
    ).toEqual([{ entityId: "light.fremd", hiddenBy: "user" }]);
  });

  it("lets members be seen again when the group stops hiding them, unless another group hides them", () => {
    expect(
      hiddenRepairs({
        before: map({ "light.eins": "integration", "light.zwei": "integration" }),
        after: map({ "light.eins": null, "light.zwei": null }),
        hidBefore: true,
        hiddenByOthers: new Set(["light.zwei"]),
      }),
    ).toEqual([{ entityId: "light.zwei", hiddenBy: "user" }]);
  });

  it("shows members taken out again when asked, unless another group hides them", () => {
    expect(
      hiddenRepairs({
        before: map({ "light.drei": "integration", "light.vier": "integration" }),
        after: map({ "light.drei": "integration", "light.vier": "integration" }),
        hidBefore: true,
        hiddenByOthers: new Set(["light.vier"]),
        showAgain: new Set(["light.drei", "light.vier"]),
      }),
    ).toEqual([{ entityId: "light.drei", hiddenBy: null }]);
  });

  it("changes nothing where HA left everything as it was, and skips entities that are gone", () => {
    expect(
      hiddenRepairs({
        before: map({ "light.eins": "user", "light.weg": "user" }),
        after: map({ "light.eins": "user" }),
        hidBefore: false,
        hiddenByOthers: new Set(),
      }),
    ).toEqual([]);
  });
});
