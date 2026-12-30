import { askedOf, ownIdOf, TRIGGER_CONDITION } from "@/core/flow/triggerIdAsks";
import type { BlockChip, ChipEdit, ConfigPath, DisplayBlock, TriggerIdUse } from "@/types/editor";
import { asksFor, ownAskLines } from "@/utils/blueprints/ownAsks";
import { isRecord } from "@/utils/record";

import { parsePath } from "../configPath";
import { flatTriggers } from "../flatTriggers";
import { shortText } from "../foldSummary";
import { readsId, readsTriggerId } from "../ownTriggerIds";
import type { FlowTexts } from "./context";

/**
 * The IDs of an automation's triggers (0.17.0, G2). A trigger shows its ID in the quiet line under
 * its sentence, or offers one behind "+ Option"; every "Ausgelöst durch" names the triggers it asks
 * for by their sentences, and an ID no trigger has in orange. Picking and following happen when the
 * chips are clicked (`triggerIdChoices.ts`): there the flow is the one shown at that moment.
 */

/** The texts this needs; without them "Ausgelöst durch" names the IDs as before. */
export type TriggerIdTexts = {
  /** A sentence or an ID in quotes: „Flur Bewegung · on“. */
  quoted: (text: string) => string;
  /** „Kein Auslöser hat die ID „x““. */
  none: (id: string) => string;
  /** „2 Bedingungen „Ausgelöst durch“ ziehen mit.“ */
  follow: (count: number) => string;
  /** Why "Entfernen" is grey: „Wird von 1 Bedingung „Ausgelöst durch“ benutzt.“ */
  usedBy: (count: number) => string;
  /** A formula reads the ID: there it stays as it is. */
  formulaKeeps: (ids: string[]) => string;
  /** „Die Vorgabe von „Danach“ fragt nach dieser ID.“: conditions shown nowhere in the flow. */
  inDefaults: (places: string[]) => string;
  /** Own steps automations put in these places of an own blueprint do not follow (Session 109). */
  ownStepsElsewhere: (places: string[]) => string;
  /** „„Heizung Bad“ fragt in „Danach“ nach „x“. …“: own steps of automations, by name (Session 140). */
  ownAsks: (flows: string[], places: string[], id: string) => string;
  /** A formula in own steps of these automations reads the ID without naming one. */
  ownReads: (flows: string[], places: string[], id: string) => string;
  /** Every name, when the line shortens them („und 2 weitere“); "" when it names all. */
  allNames: (flows: string[]) => string;
};

/** HA's condition "Ausgelöst durch", a trigger's own ID and what a condition asks for (core). */
export { askedOf, ownIdOf, TRIGGER_CONDITION };
const ID_FIELD = "id";

/** One trigger as HA counts them: those of a list of triggers one after the other. */
export type TriggerEntry = {
  block: DisplayBlock;
  path: ConfigPath;
  /** Its own ID; null when it has none. */
  ownId: string | null;
  /**
   * The ID HA gives it: its own, else its number among all triggers ("0", "1" …); null for one
   * that cannot be read here (an ingredient of a blueprint, `id: !input …`).
   */
  id: string | null;
  /** How it reads in a line: its description, else its title with its chips. */
  sentence: string;
};

export const isTriggerCondition = (raw: unknown): raw is Record<string, unknown> =>
  isRecord(raw) && raw.condition === TRIGGER_CONDITION;

/** The flow's triggers one after the other, with the ID HA gives each. */
export function triggerEntries(triggers: readonly DisplayBlock[]): TriggerEntry[] {
  return flatTriggers([...triggers]).map((block, index) => {
    const ownId = ownIdOf(block.raw);
    const hasNone = !isRecord(block.raw) || block.raw.id === undefined;
    return {
      block,
      path: parsePath(block.id),
      ownId,
      id: ownId ?? (hasNone ? String(index) : null),
      sentence: shortText(block),
    };
  });
}

/** One "Ausgelöst durch": its place and what it asks for. */
type TriggerAsk = { path: ConfigPath; value: unknown };

function asksIn(config: unknown, start: ConfigPath): TriggerAsk[] {
  const found: TriggerAsk[] = [];
  const visit = (value: unknown, path: ConfigPath): void => {
    if (Array.isArray(value)) value.forEach((item, index) => visit(item, [...path, index]));
    if (!isRecord(value)) return;
    if (isTriggerCondition(value)) found.push({ path, value: value.id });
    for (const [key, item] of Object.entries(value)) visit(item, [...path, key]);
  };
  visit(config, start);

  return found;
}

/** Every "Ausgelöst durch" of these blocks, at any depth, with its place and what it asks for. */
export const triggerConditionsIn = (blocks: readonly DisplayBlock[]): TriggerAsk[] =>
  blocks.flatMap((block) => asksIn(block.raw, parsePath(block.id)));

/**
 * Every "Ausgelöst durch" in the defaults of a blueprint's places, by the place's name: shown
 * nowhere in the flow, but left asking for an ID that is gone its steps would never run (Session
 * 108, finding 4).
 */
export const asksInDefaults = (use?: TriggerIdUse): { name: string; value: unknown }[] =>
  (use?.defaults ?? []).flatMap(({ name, value }) =>
    asksIn(value, []).map((ask) => ({ name, value: ask.value })),
  );

type Parts = { triggers: DisplayBlock[]; conditions: DisplayBlock[]; actions: DisplayBlock[] };

/** The flow's blocks with the IDs of its triggers shown (see above). */
export function withTriggerIds({
  parts,
  texts,
  use,
}: {
  parts: Parts;
  texts: FlowTexts;
  use: TriggerIdUse;
}): Parts {
  const words = texts.triggerIds;
  if (!words) return parts;
  const entries = triggerEntries(parts.triggers);
  const asks = triggerConditionsIn([...parts.conditions, ...parts.actions]);
  const inDefaults = asksInDefaults(use);
  const label = texts.labels[ID_FIELD] ?? ID_FIELD;
  const elsewhere = use.ownStepsElsewhere ?? [];
  const { ownAsks, formulas } = use;
  const context = { entries, asks, inDefaults, elsewhere, ownAsks, formulas, words, label };
  const byPath = new Map(entries.map((entry) => [entry.block.id, entry]));

  const trigger = (block: DisplayBlock): DisplayBlock => {
    const entry = byPath.get(block.id);
    if (block.branches.length > 0) {
      return { ...block, branches: block.branches.map((item) => branchOf(item, trigger)) };
    }
    return entry ? withId({ block, entry, context }) : block;
  };
  const condition = (block: DisplayBlock): DisplayBlock => {
    const own = isTriggerCondition(block.raw)
      ? { chips: askChips({ block, context, title: texts.titles.trigger ?? TRIGGER_CONDITION }) }
      : {};
    return { ...block, ...own, branches: block.branches.map((item) => branchOf(item, condition)) };
  };

  return {
    triggers: parts.triggers.map(trigger),
    conditions: parts.conditions.map(condition),
    actions: parts.actions.map(condition),
  };
}

function branchOf<Branch extends { blocks: DisplayBlock[] }>(
  branch: Branch,
  map: (block: DisplayBlock) => DisplayBlock,
): Branch {
  return { ...branch, blocks: branch.blocks.map(map) };
}

type IdContext = {
  entries: TriggerEntry[];
  asks: TriggerAsk[];
  inDefaults: { name: string; value: unknown }[];
  /** `TriggerIdUse.ownStepsElsewhere`: said while `ownAsks` is not known. */
  elsewhere: string[];
  ownAsks?: TriggerIdUse["ownAsks"];
  formulas: string[];
  words: TriggerIdTexts;
  label: string;
};

/** The trigger with its ID chip, or with "ID" behind "+ Option" while it has none. */
function withId({
  block,
  entry,
  context,
}: {
  block: DisplayBlock;
  entry: TriggerEntry;
  context: IdContext;
}): DisplayBlock {
  const { words, label } = context;
  const raw = isRecord(block.raw) ? block.raw : {};
  // An ID HA would not read as one (an empty text, a list) stays as it is, and so does the block
  if (entry.ownId === null && raw.id !== undefined) return block;

  const { id } = entry;
  if (id === null) return block;
  const isAsking = ({ value }: { value: unknown }): boolean => askedOf(value).includes(id);
  const places = context.inDefaults.filter(isAsking).map(({ name }) => name);
  const users = context.asks.filter(isAsking).length + places.length;
  // A number ("0") stands in too many formulas to count where one names it
  const { formulas: templates } = context;
  const isRead = entry.ownId === null ? templates.some(readsId) : readsTriggerId({ templates, id });
  // Formulas are never rewritten (review K1): the line says so before the change
  const notes = [
    users > 0 ? words.follow(users) : "",
    places.length > 0 ? words.inDefaults([...new Set(places)]) : "",
    isRead ? words.formulaKeeps([id]) : "",
    ...ownStepNotes(context, id),
  ].filter(Boolean);
  const named = context.ownAsks ? asksFor(context.ownAsks, id) : null;
  const title = named ? words.allNames([...named.asking.flows, ...named.reading.flows]) : "";
  const edit: ChipEdit = {
    path: [...entry.path, ID_FIELD],
    title: label,
    editor: { type: "text", isMultiline: false },
    value: raw.id,
    isRemovable: true,
    triggerId: { kind: "trigger", triggerPath: entry.path, from: id },
    ...(notes.length > 0 ? { note: notes.join(" ") } : {}),
    ...(title ? { noteTitle: title } : {}),
    ...(users > 0 && entry.ownId !== null ? { keepNote: words.usedBy(users) } : {}),
  };
  if (entry.ownId === null) return { ...block, addable: [...block.addable, edit] };

  const idChip: BlockChip = { kind: "value", label, text: words.quoted(entry.ownId), edit };
  return { ...block, idChip };
}

/**
 * Own steps automations put in the places of an own blueprint keep the ID as text: who asks for it
 * by name once the backend said it (0.17.3, Session 140), nothing when nobody does; while unknown
 * the general sentence (Session 109, gap 1).
 */
function ownStepNotes(context: IdContext, id: string): string[] {
  const { words, ownAsks, elsewhere } = context;
  if (!ownAsks) return elsewhere.length > 0 ? [words.ownStepsElsewhere(elsewhere)] : [];
  return ownAskLines(ownAsks, id, words);
}

/**
 * The chips of an "Ausgelöst durch": the triggers it asks for by their sentences in one chip, and
 * each ID no trigger has in one orange chip of its own. All of them open the choice of triggers.
 */
function askChips({
  block,
  context,
  title,
}: {
  block: DisplayBlock;
  context: IdContext;
  title: string;
}): BlockChip[] {
  const raw = isRecord(block.raw) ? block.raw : {};
  const asked = [...new Set(askedOf(raw.id))];
  const edit: ChipEdit = {
    path: [...parsePath(block.id), ID_FIELD],
    title,
    editor: { type: "choice", options: [], isMultiple: true, isTriggerIds: true },
    value: raw.id,
    isRemovable: false,
    triggerId: { kind: "condition" },
  };
  // Nothing asked yet (or only an input of a blueprint): the chip that asks for it stays
  if (asked.length === 0) return block.chips.map((chip) => (chip.edit ? { ...chip, edit } : chip));

  const { words, entries } = context;
  const sentences = asked.flatMap((id) =>
    entries.filter((entry) => entry.id === id).map((entry) => words.quoted(entry.sentence)),
  );
  const known: BlockChip[] =
    sentences.length > 0
      ? [{ kind: "value", text: [...new Set(sentences)].join(", "), edit, isSentence: true }]
      : [];
  const orphans = asked
    .filter((id) => !entries.some((entry) => entry.id === id))
    .map((id): BlockChip => ({
      kind: "value",
      text: words.none(id),
      edit,
      isMissing: true,
      isSentence: true,
    }));

  return [...known, ...orphans];
}
