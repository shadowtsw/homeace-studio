import type { StateText } from "./stateWords";
import type { ChoiceLabel, EntityChoice } from "./entityBlocks";

/**
 * The choices an entity offers where it is put in (dropped onto a flow, its context menu, the tile
 * of a place): which one goes in without a menu, and the words of each.
 */

/**
 * The one choice that goes in at once, without a menu; null when the user picks. A single choice
 * still asks when its second line says something to read, or when it asks next for a value.
 */
export function directChoiceOf(choices: readonly EntityChoice[]): EntityChoice | null {
  const [only] = choices;
  return choices.length === 1 && only && !only.isAsked && !only.eventStage ? only : null;
}

export type ChoiceTextOptions = {
  t: (key: string, params: Record<string, string>) => string;
  label: ChoiceLabel;
  /** The entity the choice is about, and whose state is in its text. */
  entityId: string;
  stateText: StateText;
};

/** The text of a choice: HA's own name for an action, else ours (`flow.drop.choice`). */
export function choiceText({ t, label, entityId, stateText }: ChoiceTextOptions): string {
  if ("text" in label) return label.text;

  const { key, params = {}, state, attribute } = label;
  if (state === undefined) return t(`flow.drop.choice.${key}`, params);

  const word = stateText({
    state,
    of: { entityIds: [entityId], ...(attribute !== undefined ? { attribute } : {}) },
  });

  return t(`flow.drop.choice.${key}`, { ...params, state: word });
}
