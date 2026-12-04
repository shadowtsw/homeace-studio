import type { GroupKind, GroupSettings } from "@/constants/groupHelpers";
import { domainOf } from "@/utils/entities/entityId";
import {
  defaultGroupSettings,
  groupKindOf,
  groupMisfit,
  withKindFields,
  type GroupMisfit,
} from "@/utils/groupHelpers";

/**
 * A group that is not in HA yet. HA needs the kind when a group is created and never changes it,
 * so the kind follows the first member ("Automatisch") unless one is chosen while it is empty.
 * The functions below change the draft in place (it is reactive in the store or the dialog).
 */
export type NewGroupDraft = {
  name: string;
  /** The folder it goes into; empty for none. */
  categoryPath: string;
  /** Null until the first member decides it (or it is chosen). */
  kind: GroupKind | null;
  /** The kind follows the first member. */
  isKindAuto: boolean;
  /** The member the automatic kind was taken from. */
  kindFrom: string | null;
  settings: GroupSettings;
  /** "Als Gruppe zusammenfassen": the ticked entities that did not fit, with why. */
  leftOut: LeftOutMember[];
};

export type LeftOutMember = { entityId: string; misfit: GroupMisfit };

export function emptyNewGroup(categoryPath: string | null): NewGroupDraft {
  return {
    name: "",
    categoryPath: categoryPath ?? "",
    kind: null,
    isKindAuto: true,
    kindFrom: null,
    settings: defaultGroupSettings(null),
    leftOut: [],
  };
}

/**
 * "Als Gruppe zusammenfassen": the first entity that fits decides the kind, the others of that kind
 * come along in their order, the rest is left out with why.
 */
export function newGroupFrom({
  categoryPath,
  entityIds,
}: {
  categoryPath: string | null;
  entityIds: readonly string[];
}): NewGroupDraft {
  const draft = emptyNewGroup(categoryPath);
  for (const entityId of entityIds) {
    const misfit = addNewGroupMember({ draft, entityId });
    if (misfit) draft.leftOut.push({ entityId, misfit });
  }

  return draft;
}

/** Something was put in: it counts as unsaved work. */
export function isNewGroupStarted(draft: NewGroupDraft | null): boolean {
  return draft !== null && (draft.settings.members.length > 0 || draft.name.trim() !== "");
}

/**
 * Only while it has no members; after that the members decide (each fits one kind only).
 * Null goes back to "Automatisch".
 */
export function chooseNewGroupKind({
  draft,
  kind,
}: {
  draft: NewGroupDraft;
  kind: GroupKind | null;
}): void {
  if (draft.settings.members.length > 0) return;

  draft.isKindAuto = kind === null;
  draft.kind = kind;
  draft.kindFrom = null;
  draft.settings = kind ? withKindFields({ settings: draft.settings, kind }) : draft.settings;
}

/** @returns Why it cannot join, or null when it joined. The first member decides the kind. */
export function addNewGroupMember({
  draft,
  entityId,
}: {
  draft: NewGroupDraft;
  entityId: string;
}): GroupMisfit | null {
  const { kind, settings } = draft;
  const misfit = groupMisfit({ entityId, kind, members: settings.members, selfId: null });
  if (misfit) return misfit;

  if (!kind) {
    const memberKind = groupKindOf(domainOf(entityId));
    if (!memberKind) return "noGroup";
    draft.kind = memberKind;
    draft.kindFrom = entityId;
    draft.settings = withKindFields({ settings, kind: memberKind });
  }
  draft.settings.members = [...draft.settings.members, entityId];
  // Put in later after all: no longer "Nicht übernommen"
  draft.leftOut = draft.leftOut.filter((left) => left.entityId !== entityId);

  return null;
}

/** Without members, an automatic kind is open again. */
export function removeNewGroupMember({
  draft,
  entityId,
}: {
  draft: NewGroupDraft;
  entityId: string;
}): void {
  const members = draft.settings.members.filter((member) => member !== entityId);
  draft.settings.members = members;
  if (!draft.isKindAuto) return;

  if (members.length === 0) {
    draft.kind = null;
    draft.kindFrom = null;
    // The kind's own fields go with it; "Mitglieder verstecken" stays as chosen
    draft.settings = { members: [], hideMembers: draft.settings.hideMembers };
  } else if (draft.kindFrom === entityId) {
    draft.kindFrom = members[0] ?? null;
  }
}
