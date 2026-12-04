import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import { NEW_GROUP_ID } from "@/constants/groupHelpers";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";

const GROUP = "light.ground";

describe("groupDraftsStore", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("never replaces a started new group", () => {
    const drafts = useGroupDraftsStore();

    expect(drafts.startNew("Haus")).toBe(false);
    expect(drafts.unsavedIds.has(NEW_GROUP_ID)).toBe(false);

    drafts.addNewMember("light.hall");
    expect(drafts.unsavedIds.has(NEW_GROUP_ID)).toBe(true);
    expect(drafts.startNew(null)).toBe(true);
    expect(drafts.newGroup?.categoryPath).toBe("Haus");
    expect(drafts.newGroup?.settings.members).toEqual(["light.hall"]);
  });

  it("„Als Gruppe zusammenfassen“ starts from the ticked ones, never in place of a started group", () => {
    const drafts = useGroupDraftsStore();

    expect(drafts.startFrom({ categoryPath: "Haus", entityIds: ["light.a", "person.tim"] })).toBe(
      false,
    );
    expect(drafts.newGroup?.settings.members).toEqual(["light.a"]);
    expect(drafts.newGroup?.leftOut).toEqual([{ entityId: "person.tim", misfit: "noGroup" }]);

    expect(drafts.startFrom({ categoryPath: null, entityIds: ["switch.b"] })).toBe(true);
    expect(drafts.newGroup?.settings.members).toEqual(["light.a"]);
  });

  it("drops a new group nothing was put into when something else opens", () => {
    const drafts = useGroupDraftsStore();
    drafts.startNew(null);
    drafts.dropUnstarted();
    expect(drafts.newGroup).toBeNull();

    drafts.startNew(null);
    drafts.addNewMember("light.hall");
    drafts.dropUnstarted();
    expect(drafts.newGroup).not.toBeNull();

    drafts.discardNew();
    expect(drafts.newGroup).toBeNull();
  });

  it("keeps edits until they match HA again, with the members to show again", () => {
    const drafts = useGroupDraftsStore();
    const saved = { members: ["light.a", "light.b"], hideMembers: true };

    drafts.keepEdit({
      entityId: GROUP,
      saved,
      value: { ...saved, members: ["light.a"] },
      showAgain: ["light.b"],
    });
    expect(drafts.unsavedIds.has(GROUP)).toBe(true);
    expect(drafts.edits[GROUP]?.showAgain).toEqual(["light.b"]);

    drafts.keepEdit({ entityId: GROUP, saved, value: { ...saved }, showAgain: [] });
    expect(drafts.unsavedIds.has(GROUP)).toBe(false);
  });

  it("remembers what HA had when the edits started", () => {
    const drafts = useGroupDraftsStore();
    const first = { members: ["light.a"], hideMembers: false };
    const later = { members: ["light.a", "light.c"], hideMembers: false };

    drafts.keepEdit({
      entityId: GROUP,
      saved: first,
      value: { ...first, hideMembers: true },
      showAgain: [],
    });
    drafts.keepEdit({
      entityId: GROUP,
      saved: later,
      value: { ...later, hideMembers: true },
      showAgain: [],
    });
    expect(drafts.edits[GROUP]?.base).toEqual(first);

    drafts.dropEdit(GROUP);
    expect(drafts.unsavedIds.size).toBe(0);
  });

  it("notes left-out members of a copy only when there are some", () => {
    const drafts = useGroupDraftsStore();
    drafts.noteCopy({ entityId: "light.copy", leftOut: 0 });
    expect(drafts.copyNotes).toEqual({});

    drafts.noteCopy({ entityId: "light.copy", leftOut: 2 });
    expect(drafts.copyNotes["light.copy"]).toBe(2);
    drafts.forgetCopyNote("light.copy");
    expect(drafts.copyNotes).toEqual({});
  });
});
