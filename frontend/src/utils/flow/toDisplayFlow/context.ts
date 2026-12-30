import type {
  AddTarget,
  BlockChip,
  BlockSection,
  DeviceWords,
  DisplayBlock,
  DisplayBranch,
  EditorCatalog,
} from "@/types/editor";
import { asList } from "@/utils/list";

import { parsePath } from "../configPath";
import type { MatchWords } from "../entityMatch";
import { enabledStateOf } from "../enabledState";
import type { FormatTexts } from "../formatValue";
import type { AttributeText, StateText } from "../stateWords";
import type { ThresholdTexts } from "../threshold";
import { withKeptItem } from "./keptParts";
import type { TriggerIdTexts } from "./triggerIds";

/** Texts the converter needs; filled from the locale files by the caller. */
export type FlowTexts = FormatTexts & {
  /** Titles of hand-made blocks by kind, plus "unknown". */
  titles: Record<string, string>;
  /** Labels of classic fields and branches ("to", "for", "then", "else", …). */
  labels: Record<string, string>;
  /** Labels of fixed choices like "sunset" or "mon". */
  choices: Record<string, string>;
  /** The ways to give a value by `EditVariant.key`, e.g. "Feste Zahl" and "Wert einer Entität". */
  variants: Record<string, string>;
  /** HA's "any state", e.g. "beliebiger Zustand". */
  anyState: string;
  /** Title of the entity editor, e.g. "Entität". */
  entity: string;
  /** HA's "unknown entity", for device blocks whose entity HA does not have. */
  unknownEntity?: string;
  /** HA's threshold in words (0.17.0, G7); without them it reads like any other value. */
  threshold?: ThresholdTexts;
  /** The IDs of the triggers (0.17.0, G2); without them "Ausgelöst durch" names the IDs as before. */
  triggerIds?: TriggerIdTexts;
  /** HA's `all` and `none` of an `entity_id` in the app's words (Session 140); else as they are. */
  matchWords?: MatchWords;
};

/** What device blocks name, and HA's words for them. */
export type DeviceContext = {
  /** Device names by ID; null for devices HA no longer has. */
  names: Record<string, string | null>;
  /** Entity IDs by what the blocks name (entity or registry ID); null for those HA no longer has. */
  entities: Record<string, string | null>;
  words: DeviceWords;
};

/** Names for target IDs that are neither entities nor areas; IDs without a name show as they are. */
export type TargetNames = {
  floors: Record<string, string>;
  labels: Record<string, string>;
  /** Tags, which a trigger names by their ID. */
  tags?: Record<string, string>;
};

export type Raw = Record<string, unknown>;

export type Context = {
  catalog: EditorCatalog | null;
  names: Record<string, string>;
  targetNames: TargetNames;
  texts: FlowTexts;
  stateText: StateText;
  attributeText: AttributeText;
  /** The IDs of the automation's triggers, for conditions that ask which one it was. */
  triggerIds: string[];
  devices: DeviceContext;
  /**
   * Places of an own blueprint still without a value (`ToDisplayFlowOptions.missingPaths`): `null`
   * stands there, and the flow asks for it as for a field that is not set.
   */
  missingPaths: ReadonlySet<string>;
  /**
   * A recipe's marker of an ingredient (`ToDisplayFlowOptions.isPlace`): in a part of a value
   * (`delay: {hours: 1, minutes: !input x}`) it gets a chip of its own (Fund 91).
   */
  isPlace: (value: unknown) => boolean;
};

/** One list of blocks in the config: its value and where it sits (`id` style, "actions.2.then"). */
export type BlockListOptions = {
  value: unknown;
  path: string;
  context: Context;
};

/** One block: its config and its id, which is its place in the config ("actions.2"). */
export type BlockOptions = {
  raw: Raw;
  id: string;
  context: Context;
};

/** A block of a hand-made kind ("delay", "if", …) without chips or branches yet. */
export type MakeBlock = (kind: string) => DisplayBlock;

/** A branch whose blocks all come from one list of the given section. */
export type MakeBranch = (options: {
  label: string;
  section: BlockSection;
  key: string;
}) => DisplayBranch;

/** What a hand-made block with branches is built from (loops, waits). */
export type StructuralBlockOptions = BlockOptions & { make: MakeBlock; branch: MakeBranch };

const PATH_SEPARATOR = ".";

export const KEY_SEPARATOR = ".";

export const asText = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;
/** For blocks whose single value needs no name, like the duration of "Warten". */
export const unlabeled = (chips: BlockChip[]): BlockChip[] =>
  chips.map((chip) => ({ ...chip, label: undefined }));
/** Appends one level to a block id: `join("actions", 2)` → "actions.2". */
export const join = (path: string, part: string | number): string =>
  `${path}${PATH_SEPARATOR}${part}`;

export type AddTargetOptions = {
  section: BlockSection;
  path: string;
};

export const addTarget = ({ section, path }: AddTargetOptions): AddTarget => ({
  section,
  listPath: parsePath(path),
});

export type ListBlocksOptions = {
  value: unknown;
  path: string;
  context: Context;
  /** Builds the block of one list item; `id` is the item's place in the config. */
  build: (item: { raw: unknown; id: string }) => DisplayBlock;
};

/**
 * Builds the blocks of one list and tells each where it sits, for moving, duplicating and
 * deleting. HA allows a single item instead of a list; it counts as a list of one.
 */
export function listBlocks({ value, path, context, build }: ListBlocksOptions): DisplayBlock[] {
  const items = asList(value);
  const listPath = parsePath(path);

  return items.map((raw, index) => {
    const block = withKeptItem({ block: build({ raw, id: join(path, index) }), raw, context });
    return { ...block, position: { listPath, index, count: items.length } };
  });
}

export type BaseBlockOptions = {
  section: BlockSection;
  icon: string;
  title: string;
  id: string;
  raw: Raw;
};

export function baseBlock({ section, icon, title, id, raw }: BaseBlockOptions): DisplayBlock {
  // The user's own words for the block (HA's "Umbenennen"), as one line of text; HA reads a number
  // (`alias: 2024`) as text too
  const { alias } = raw;
  const description =
    typeof alias === "string" || typeof alias === "number" ? `${alias}`.trim() : "";

  return {
    id,
    section,
    icon,
    title,
    chips: [],
    defaults: [],
    branches: [],
    // Set by listBlocks; every block comes from a list.
    position: { listPath: [], index: 0, count: 1 },
    isDisabled: enabledStateOf(raw.enabled) === "off",
    addable: [],
    isUnknown: false,
    raw,
    ...(description ? { description } : {}),
  };
}
