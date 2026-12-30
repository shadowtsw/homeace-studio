import type { EntityOption } from "@/types/editor";

import type { EntityChoice } from "./entityBlocks";

/** "Und wenn" with a number: above or below the value it has right now. */
export function numberChoices(entity: EntityOption): EntityChoice[] {
  const entityId = entity.entityId;
  const value = Number(entity.state);

  return [
    {
      label: { key: "isAbove" },
      item: { condition: "numeric_state", entity_id: entityId, above: value },
    },
    {
      label: { key: "isBelow" },
      item: { condition: "numeric_state", entity_id: entityId, below: value },
    },
  ];
}

/**
 * "Und wenn" with a password helper: its value stays hidden, so no state is offered. The block goes in
 * without one, and its field asks for the text (a required field, toDisplayFlow/blocks.ts). The
 * second line says so before the click.
 */
export function hiddenValueChoice(entityId: string): EntityChoice {
  return {
    label: { key: "isTypedState" },
    sub: { key: "isTypedStateSub" },
    isAsked: true,
    item: { condition: "state", entity_id: entityId },
  };
}
