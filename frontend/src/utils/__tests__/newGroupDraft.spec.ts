import { describe, expect, it } from "vitest";

import {
  addNewGroupMember,
  chooseNewGroupKind,
  emptyNewGroup,
  isNewGroupStarted,
  newGroupFrom,
  removeNewGroupMember,
} from "@/utils/newGroupDraft";

describe("newGroupDraft", () => {
  it("counts as started once it has a name or a member", () => {
    const draft = emptyNewGroup("Haus");

    expect(draft.categoryPath).toBe("Haus");
    expect(isNewGroupStarted(draft)).toBe(false);
    expect(isNewGroupStarted({ ...draft, name: "Licht" })).toBe(true);
    expect(isNewGroupStarted(null)).toBe(false);
  });

  it("takes the kind from the first member, then only the same kind", () => {
    const draft = emptyNewGroup(null);

    expect(addNewGroupMember({ draft, entityId: "light.hall" })).toBeNull();
    expect(draft.kind).toBe("light");
    expect(draft.kindFrom).toBe("light.hall");
    expect(draft.settings.all).toBe(false);
    expect(isNewGroupStarted(draft)).toBe(true);

    expect(addNewGroupMember({ draft, entityId: "switch.fan" })).toBe("otherKind");
    expect(addNewGroupMember({ draft, entityId: "light.hall" })).toBe("already");
    expect(addNewGroupMember({ draft, entityId: "person.tim" })).toBe("noGroup");
    expect(draft.settings.members).toEqual(["light.hall"]);
  });

  it("opens the automatic kind again when the last member leaves", () => {
    const draft = emptyNewGroup(null);
    draft.settings.hideMembers = true;
    addNewGroupMember({ draft, entityId: "light.hall" });
    addNewGroupMember({ draft, entityId: "light.kitchen" });

    removeNewGroupMember({ draft, entityId: "light.hall" });
    expect(draft.kindFrom).toBe("light.kitchen");
    expect(draft.kind).toBe("light");

    removeNewGroupMember({ draft, entityId: "light.kitchen" });
    expect(draft.kind).toBeNull();
    expect(draft.settings).toEqual({ members: [], hideMembers: true });
  });

  it("keeps a chosen kind without members", () => {
    const draft = emptyNewGroup(null);
    chooseNewGroupKind({ draft, kind: "sensor" });

    expect(draft.isKindAuto).toBe(false);
    expect(addNewGroupMember({ draft, entityId: "light.hall" })).toBe("otherKind");
    addNewGroupMember({ draft, entityId: "sensor.temp" });
    removeNewGroupMember({ draft, entityId: "sensor.temp" });
    expect(draft.kind).toBe("sensor");
  });

  it("lets the kind be chosen only while there are no members", () => {
    const draft = emptyNewGroup(null);
    addNewGroupMember({ draft, entityId: "light.hall" });

    chooseNewGroupKind({ draft, kind: "switch" });
    expect(draft.kind).toBe("light");

    removeNewGroupMember({ draft, entityId: "light.hall" });
    chooseNewGroupKind({ draft, kind: "switch" });
    expect(draft.kind).toBe("switch");
    chooseNewGroupKind({ draft, kind: null });
    expect(draft.kind).toBeNull();
    expect(draft.isKindAuto).toBe(true);
  });
});

describe("newGroupFrom: „Als Gruppe zusammenfassen“", () => {
  it("the first that fits decides the kind, the same kind comes along, the rest is left out", () => {
    const draft = newGroupFrom({
      categoryPath: "Haus",
      entityIds: [
        "person.tim",
        "binary_sensor.window_bath",
        "light.garden",
        "binary_sensor.window_bed",
      ],
    });

    expect(draft.kind).toBe("binary_sensor");
    expect(draft.isKindAuto).toBe(true);
    expect(draft.kindFrom).toBe("binary_sensor.window_bath");
    expect(draft.settings.members).toEqual([
      "binary_sensor.window_bath",
      "binary_sensor.window_bed",
    ]);
    expect(draft.categoryPath).toBe("Haus");
    expect(draft.leftOut).toEqual([
      { entityId: "person.tim", misfit: "noGroup" },
      { entityId: "light.garden", misfit: "otherKind" },
    ]);
    expect(isNewGroupStarted(draft)).toBe(true);
  });

  it("with nothing that fits, it stays empty and not started", () => {
    const draft = newGroupFrom({
      categoryPath: null,
      entityIds: ["person.tim", "input_boolean.x"],
    });

    expect(draft.kind).toBeNull();
    expect(draft.settings.members).toEqual([]);
    expect(draft.leftOut.map((left) => left.misfit)).toEqual(["noGroup", "noGroup"]);
    expect(isNewGroupStarted(draft)).toBe(false);
  });

  it("one put in later is no longer named as left out", () => {
    const draft = newGroupFrom({ categoryPath: null, entityIds: ["light.hall", "switch.fan"] });
    removeNewGroupMember({ draft, entityId: "light.hall" });
    addNewGroupMember({ draft, entityId: "switch.fan" });

    expect(draft.kind).toBe("switch");
    expect(draft.leftOut).toEqual([]);
  });
});
