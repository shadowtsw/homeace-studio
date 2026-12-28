import {
  ACTION_DOMAINS,
  DELETABLE_FLOW_DOMAINS,
  DELETABLE_HELPER_DOMAINS,
  DELETABLE_SCENE_DOMAINS,
  ENTRY_ACTION,
  ENTRY_KIND,
  STATE_ON,
  type EntryAction,
} from "@/constants/entries";
import { isEditableTemplateKind } from "@/constants/templateHelpers";
import type { Entry, EntryKind } from "@/types/entry";

/**
 * Deleted automations, scripts and scenes are kept 30 days in "Kürzlich gelöscht" (Git light);
 * helpers are gone for good.
 */
export function goesToTrash(kind: EntryKind): boolean {
  return kind !== ENTRY_KIND.helper;
}

export type SupportsActionOptions = {
  /** Disabled entities have no state and cannot act. */
  entry: Entry;
  action: EntryAction;
};

/**
 * Whether HA supports an action for this entry (mirrors the backend).
 */
export function supportsAction({ entry, action }: SupportsActionOptions): boolean {
  return !entry.isDisabled && ACTION_DOMAINS[action].includes(entry.domain);
}

/** An on/off switch makes sense when the entry can be switched both ways. */
export function canToggle(entry: Entry): boolean {
  return (
    supportsAction({ entry, action: ENTRY_ACTION.turnOn }) &&
    supportsAction({ entry, action: ENTRY_ACTION.turnOff })
  );
}

export function isOn(entry: Entry): boolean {
  return entry.state === STATE_ON;
}

/** The action a switch triggers: off when it is on, on otherwise. */
export function toggleAction(entry: Entry): EntryAction {
  return isOn(entry) ? ENTRY_ACTION.turnOff : ENTRY_ACTION.turnOn;
}

/**
 * Storage helpers, group, template and "Schalter als …" helpers, automations, scripts and scenes can
 * be deleted here (the backend refuses flows and scenes from packages); YAML groups and scenes of
 * integrations only in HA.
 */
export function canDelete(entry: Entry): boolean {
  return (
    entry.isInRegistry &&
    entry.isIntegrationScene !== true &&
    (entry.isGroupHelper === true ||
      entry.switchAs !== undefined ||
      entry.isTemplateHelper === true ||
      DELETABLE_HELPER_DOMAINS.includes(entry.domain) ||
      DELETABLE_FLOW_DOMAINS.includes(entry.domain) ||
      DELETABLE_SCENE_DOMAINS.includes(entry.domain))
  );
}

/**
 * HomeAce Studio copies automations, scripts, scenes, storage helpers, group helpers and the template
 * helpers it changes (sensor, binary sensor) with folder, labels and area (like deleting, the backend
 * refuses flows and scenes from packages); scenes of integrations never (HA keeps them).
 */
export function canDuplicate(entry: Entry): boolean {
  return (
    entry.isInRegistry &&
    entry.isIntegrationScene !== true &&
    (entry.isGroupHelper === true ||
      (entry.isTemplateHelper === true && isEditableTemplateKind(entry.domain)) ||
      DELETABLE_FLOW_DOMAINS.includes(entry.domain) ||
      DELETABLE_SCENE_DOMAINS.includes(entry.domain) ||
      DELETABLE_HELPER_DOMAINS.includes(entry.domain))
  );
}

/**
 * A helper HA does not manage itself (group, template, "Schalter als …"): a new state of it sends no
 * message of its own, it only comes with the live values.
 */
export function hasOnlyLiveState(entry: Entry): boolean {
  return entry.kind === "helper" && !DELETABLE_HELPER_DOMAINS.includes(entry.domain);
}

/** Helpers whose settings HomeAce Studio edits: the storage helpers (input_*, counter, timer). */
export function hasEditableSettings(entry: Entry): boolean {
  return entry.isInRegistry && DELETABLE_HELPER_DOMAINS.includes(entry.domain);
}
