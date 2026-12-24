import type {
  DeviceWords,
  DisplayFlow,
  EditorCatalog,
  Flow,
  PlaceDefault,
  TriggerIdUse,
} from "@/types/editor";
import type { OwnAsk } from "@/types/ownPlan";
import { asRecord } from "@/utils/record";

import { templatesOf } from "../ownTriggerIds";
import type { AttributeText, StateText } from "../stateWords";
import { actionBlocks } from "./actions";
import { addTarget, asText, type Context, type FlowTexts, type TargetNames } from "./context";
import { keyIn } from "./keyIn";
import { withSameNames } from "./sameNames";
import { withTriggerIds } from "./triggerIds";
import { conditionBlocks, flatTriggerConfigs, triggerBlocks } from "./triggers";

export type { FlowTexts, TargetNames } from "./context";
export type { TriggerIdTexts } from "./triggerIds";
export { deviceDomainsIn } from "./devices";

const NO_TARGET_NAMES: TargetNames = { floors: {}, labels: {} };
const NO_DOUBLE_NAMES: ReadonlySet<string> = new Set();

/** What HA does when the config has no `mode`. */
const DEFAULT_MODE = "single";

export type ToDisplayFlowOptions = {
  flow: Flow;
  catalog: EditorCatalog | null;
  texts: FlowTexts;
  targetNames?: TargetNames;
  /** Without it states show as HA stores them. */
  stateText?: StateText;
  /** Without it attributes show by their technical name. */
  attributeText?: AttributeText;
  /** HA's words of device blocks by integration; without them they read "Gerät" and their kind. */
  deviceWords?: DeviceWords;
  /** A blueprint's defaults: their steps may ask for a trigger ID, shown nowhere in the flow. */
  placeDefaults?: PlaceDefault[];
  /** Places where an own blueprint waits for a value ("Fest" without one), dotted; none elsewhere. */
  missingPaths?: readonly string[];
  /** An own blueprint in use: its places for own steps, whose steps never follow an ID. */
  ownStepsElsewhere?: string[];
  /** Who asks for which ID there, when known (Session 140): then said by name instead. */
  ownAsks?: OwnAsk[];
  /** A recipe's marker of an ingredient (`recipeDisplayFlow`); nothing is one elsewhere. */
  isPlace?: (value: unknown) => boolean;
  /**
   * The entities whose full name another one has too (`lookupsStore.doubleNameIds`): their chips
   * carry the ID beside the name (0.17.3). Without it no chip does.
   */
  doubleNameIds?: ReadonlySet<string>;
};

/**
 * Turns the stored config of an automation or script into blocks for the flow view.
 *
 * Nothing is dropped: blocks the editor does not know become "unknown" blocks with their raw
 * config, so the view can still list them and saving keeps them unchanged. Editable chips carry
 * their exact place in the config (`edit.path`), so an edit changes only that one value.
 */
export function toDisplayFlow({
  flow,
  catalog,
  texts,
  targetNames = NO_TARGET_NAMES,
  stateText = ({ state }) => state,
  attributeText = ({ attribute }) => attribute,
  deviceWords = {},
  placeDefaults = [],
  missingPaths = [],
  ownStepsElsewhere = [],
  ownAsks,
  isPlace = () => false,
  doubleNameIds = NO_DOUBLE_NAMES,
}: ToDisplayFlowOptions): DisplayFlow {
  const config = flow.config;
  const mode = asText(config.mode) ?? DEFAULT_MODE;
  // New syntax (triggers/conditions/actions) with a fallback to the old one; paths use the key
  // the config really has.
  const triggerKey = keyIn({ raw: config, keys: ["triggers", "trigger"] });
  const conditionKey = keyIn({ raw: config, keys: ["conditions", "condition"] });
  const actionKey = keyIn({ raw: config, keys: ["actions", "action"] });
  const triggerIds = flatTriggerConfigs(config[triggerKey])
    .map((trigger) => asText(asRecord(trigger).id))
    .filter((id) => id !== undefined);
  const names = flow.entityNames;
  const words = { stateText, attributeText };
  const devices = {
    names: flow.deviceNames ?? {},
    entities: flow.deviceEntities ?? {},
    words: deviceWords,
  };
  const context: Context = {
    catalog,
    names,
    targetNames,
    texts,
    ...words,
    triggerIds,
    devices,
    missingPaths: new Set(missingPaths),
    isPlace,
  };

  if (flow.kind === "script") {
    const sequence = addTarget({ section: "action", path: "sequence" });

    const script = {
      mode,
      triggers: [],
      conditions: [],
      actions: actionBlocks({ value: config.sequence, path: "sequence", context }),
      add: { triggers: sequence, conditions: sequence, actions: sequence },
    };
    return withSameNames(script, doubleNameIds);
  }

  const blocks = {
    triggers: triggerBlocks({ value: config[triggerKey], path: triggerKey, context }),
    conditions: conditionBlocks({ value: config[conditionKey], path: conditionKey, context }),
    actions: actionBlocks({ value: config[actionKey], path: actionKey, context }),
  };
  // Triggers name their IDs, "Ausgelöst durch" names the triggers (0.17.0, G2); not in steps shown
  // without the triggers of their flow (a blueprint place's own steps)
  const use: TriggerIdUse | null =
    config[triggerKey] === undefined
      ? null
      : {
          formulas: templatesOf([config, placeDefaults.map((item) => item.value)]),
          defaults: placeDefaults,
          ownStepsElsewhere,
          ...(ownAsks && { ownAsks }),
        };
  const withIds = use ? withTriggerIds({ parts: blocks, texts, use }) : blocks;
  // After everything that reads the chips' texts: the IDs of same names stand in fields of their own
  const parts = withSameNames(withIds, doubleNameIds);

  return {
    mode,
    ...parts,
    add: {
      triggers: addTarget({ section: "trigger", path: triggerKey }),
      conditions: addTarget({ section: "condition", path: conditionKey }),
      actions: addTarget({ section: "action", path: actionKey }),
    },
    ...(use ? { triggerIdUse: use } : {}),
  };
}
