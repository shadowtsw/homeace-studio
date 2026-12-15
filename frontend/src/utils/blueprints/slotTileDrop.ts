import type { BlockSection, EditorCatalog, EntityOption } from "@/types/editor";
import type { EventValueHistory } from "@/utils/flow/eventValues";
import { entityFit, type EntityChoice } from "@/utils/flow/entityBlocks";
import { directChoiceOf } from "@/utils/flow/entityChoices";

/**
 * The tile of a place for own steps as a drop area (0.17.0, Fund 26, owner 15.12.: „die Kachel hat
 * keine eigenen Regeln“). Letting go on the tile is what a click on the row of the place's list does
 * (Fund 21): the entity goes to the end of the place's own steps, with the same choices. So the tile
 * asks the same test as dropping it onto the place's lane (`useFlowEntityDrop` with `isLane`) and
 * as the place's list (`stepCandidatesFor`): `entityFit` at the place `lane`.
 */

/** The open entry (A4) in its own place would start itself; the words say which kind it is. */
export function selfKindOf(entityId: string): "script" | "automation" {
  return entityId.startsWith("script.") ? "script" : "automation";
}

export type SlotTileAnswer =
  /** Why not, as a key of the texts (the same sentence the place says). */
  | { isOk: false; whyKey: string }
  /** It goes in; `direct` is the one choice that needs no menu, null when the user picks. */
  | { isOk: true; direct: EntityChoice | null };

/**
 * What letting go of `entity` on the tile of a place of `section` does.
 *
 * @example slotTileAnswer({ entity: script, section: "action", catalog, eventHistory: null, selfId: "" })
 *   // { isOk: true, direct: null }: "Ausführen" or "Starten, ohne zu warten"
 */
export function slotTileAnswer({
  entity,
  section,
  catalog,
  eventHistory,
  selfId,
}: {
  entity: EntityOption;
  section: BlockSection;
  catalog: EditorCatalog | null;
  eventHistory: EventValueHistory | null;
  /** The open entry (A4); empty while filling in a new one (A3). */
  selfId: string;
}): SlotTileAnswer {
  if (selfId !== "" && entity.entityId === selfId) {
    return { isOk: false, whyKey: `blueprints.fill.list.selfWhy.${selfKindOf(selfId)}` };
  }
  const fit = entityFit({ entity, section, catalog, place: "lane", eventHistory });
  if ("reason" in fit) return { isOk: false, whyKey: `flow.drop.why.${fit.reason}` };
  return { isOk: true, direct: directChoiceOf(fit.choices) };
}
