import type {
  AttributeSource,
  BlockChip,
  ChipEdit,
  DisplayBlock,
  DisplayFlow,
  StateSource,
  ValueEditor,
} from "@/types/editor";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { hasOpenStates } from "@/utils/flow/knownStates";
import type { AttributeText, StateText } from "@/utils/flow/stateWords";

/**
 * HA's words at the places of a blueprint's ingredients. The flow view sees a marker there instead of
 * an entity; `resolve` turns the marker into what the ingredient stands for (its entity, else the
 * kinds its selector allows). Texts and value windows look the same way: when only the texts did, a
 * window offered nothing and kept a typed "Erkannt" as it was (0.17.0, Fund 43).
 */
type Resolve = (of: StateSource) => StateSource;

/** Entity IDs in a value: one, or a list (a selector with `multiple`). */
function entityIdsIn(value: unknown): string[] {
  const list = Array.isArray(value) ? value : [value];
  return list.filter((item): item is string => typeof item === "string" && item.includes("."));
}

/**
 * What an ingredient stands for: the entity filled in (A3, A4) or its default, else the kinds its
 * selector allows (`allowed`, the places of HA's words).
 */
export function ingredientSource({
  value,
  ingredient,
  allowed,
}: {
  value: unknown;
  ingredient: Pick<Ingredient, "default">;
  allowed: string[][];
}): StateSource {
  const named = entityIdsIn(value ?? ingredient.default);
  // A default is only one of the things it can be, so its selector still says what nobody can list
  const isFilled = entityIdsIn(value).length > 0;
  const isOpen = !isFilled && hasOpenStates(allowed);
  const isDefault = !isFilled && named.length > 0;
  const places = named.length > 0 ? [] : allowed;

  return { entityIds: named, places, isOpen, ...(isDefault ? { isDefault } : {}) };
}

/** A source with its things replaced by what each of them stands for. */
export function joinedSource({
  of,
  parts,
}: {
  of: StateSource;
  parts: StateSource[];
}): StateSource {
  const isOpen = [of, ...parts].some((part) => part.isOpen);
  const isDefault = parts.some((part) => part.isDefault);

  return {
    ...of,
    entityIds: parts.flatMap((part) => part.entityIds),
    places: [of, ...parts].flatMap((part) => part.places ?? []),
    ...(isOpen ? { isOpen } : {}),
    ...(isDefault ? { isDefault } : {}),
  };
}

type Texts = { stateText?: StateText; attributeText?: AttributeText };

/** The texts for states and attributes, looking where the ingredients stand. */
export function resolvedTexts({ texts, resolve }: { texts: Texts; resolve: Resolve }): Texts {
  const { stateText, attributeText } = texts;

  return {
    ...(stateText && {
      stateText: ({ state, of }) => stateText({ state, of: of && resolve(of) }),
    }),
    ...(attributeText && {
      attributeText: ({ attribute, of }) => attributeText({ attribute, of: resolve(of) }),
    }),
  };
}

/** The flow with every value window (chips, "+ Option", "ist" / "ist nicht") looking there as well. */
export function withResolvedEditors({
  flow,
  resolve,
}: {
  flow: DisplayFlow;
  resolve: Resolve;
}): DisplayFlow {
  const chip = (item: BlockChip): BlockChip =>
    item.edit ? { ...item, edit: resolvedEdit({ edit: item.edit, resolve }) } : item;

  const block = (item: DisplayBlock): DisplayBlock => ({
    ...item,
    chips: item.chips.map(chip),
    defaults: item.defaults.map(chip),
    addable: item.addable.map((edit) => resolvedEdit({ edit, resolve })),
    branches: item.branches.map((branch) => ({ ...branch, blocks: branch.blocks.map(block) })),
  });

  return {
    ...flow,
    triggers: flow.triggers.map(block),
    conditions: flow.conditions.map(block),
    actions: flow.actions.map(block),
  };
}

function resolvedEdit({ edit, resolve }: { edit: ChipEdit; resolve: Resolve }): ChipEdit {
  return {
    ...edit,
    editor: resolvedEditor({ editor: edit.editor, resolve }),
    ...(edit.variants && {
      variants: edit.variants.map((variant) => ({
        ...variant,
        editor: resolvedEditor({ editor: variant.editor, resolve }),
      })),
    }),
  };
}

function resolvedEditor({
  editor,
  resolve,
}: {
  editor: ValueEditor;
  resolve: Resolve;
}): ValueEditor {
  if (editor.type === "number" && editor.limitsOf) {
    return { ...editor, limitsOf: resolve(editor.limitsOf) };
  }
  if (editor.type !== "values") return editor;
  const { stateOf, attributeOf } = editor;

  return {
    ...editor,
    ...(stateOf && { stateOf: resolve(stateOf) }),
    ...(attributeOf && { attributeOf: resolvedAttributes({ attributeOf, resolve }) }),
  };
}

function resolvedAttributes({
  attributeOf,
  resolve,
}: {
  attributeOf: AttributeSource;
  resolve: Resolve;
}): AttributeSource {
  const { entityIds, places } = resolve({
    entityIds: attributeOf.entityIds,
    places: attributeOf.places,
  });

  return { ...attributeOf, entityIds, places };
}
