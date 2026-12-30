import type { ConfigPath, FieldLock } from "./editor";
import type { OwnAsk } from "./ownPlan";
import type { AttributeSource, StateSource } from "./stateSources";

/** The chips of a block and what clicking one edits; named in `editor.ts` as well. */

export type ChoiceOption = {
  value: string;
  label: string;
  /** Second line, e.g. the technical key. */
  sub?: string;
  /** The second line is plain text (where a list goes), not a technical key in mono. */
  isSubPlain?: boolean;
  /** mdi class shown before the label, for menus. */
  icon?: string;
  /** Shown in red, e.g. "Löschen". */
  isDanger?: boolean;
  /** A heading above this option: a new group starts here. Gone while the user searches. */
  heading?: string;
  /** A line to read, not to pick (like the notes of the context menu). */
  isNote?: boolean;
  /** Shown in grey and not to be picked; `sub` says why. */
  isDisabled?: boolean;
};

/** How a duration may be negative: "offset" is before or after something, "signed" plus or minus. */
export type DurationSign = "offset" | "signed";

export type DurationKind = {
  /** The value may be negative, and how the editor asks for it. */
  sign?: DurationSign;
  /** With a field for days, where HA's editor has one (an offset to a calendar event). */
  hasDays?: boolean;
  /** With a field for milliseconds, where HA's editor has one ("Warten") or the value needs it. */
  hasMilliseconds?: boolean;
  /** A new one is written as text ("-00:05:00"), where HA's editor takes nothing else. */
  isText?: boolean;
};

/** How a value is edited; derived from HA's selector or, for classic blocks, from the field. */
export type ValueEditor =
  | {
      type: "entity";
      domains: string[];
      isMultiple: boolean;
      /** Action targets only: where an area goes instead ("all lights in the living room"). */
      areaPath?: ConfigPath;
      /** Of these domains only one device class, e.g. of all sensors only timestamps. */
      deviceClasses?: Record<string, string>;
    }
  | { type: "area"; isMultiple: boolean }
  | {
      type: "number";
      min?: number;
      max?: number;
      step?: number;
      unit?: string;
      /** The entities the number goes to: they say what they take, looked up in the window (Fund 88). */
      limitsOf?: StateSource;
    }
  | { type: "boolean" }
  | {
      type: "choice";
      options: ChoiceOption[];
      isMultiple: boolean;
      /** The IDs of the triggers, picked by their sentences or typed (0.17.0, G2). */
      isTriggerIds?: boolean;
    }
  | ({ type: "duration" } & DurationKind)
  | { type: "time" }
  | { type: "date" }
  | { type: "text"; isMultiline: boolean }
  | { type: "template" }
  /** One or several values, picked from suggestions or typed: states, the IDs of triggers. */
  | {
      type: "values";
      /** The values are states: suggested, and shown in HA's words. */
      stateOf?: StateSource;
      /** Never suggests these, though an entity may be in them ("unavailable"). */
      hiddenStates?: string[];
      /** Suggests only what the entities say they can be: an action with anything else fails. */
      isOwnOnly?: boolean;
      /** The value is an attribute of these entities, shown by HA's name; those they have are suggested. */
      attributeOf?: AttributeSource;
      /** Suggests these. */
      suggestions?: string[];
      /** Names of values that are IDs (tags); shown instead of them, and typing one is enough. */
      names?: Record<string, string>;
      /** Also offers HA's "any state": `null` in the config, and never together with others. */
      hasAny?: boolean;
      /** Exactly one value; another one takes its place. */
      isSingle?: boolean;
    }
  /** One or several values, typed one below the other: times, event types. */
  | {
      type: "rows";
      input: "text" | "time";
      /** Names of the values that are entities (a helper among the times); those are not typed. */
      names: Record<string, string>;
      /** Sentences for Assist: without punctuation, HA refuses it. */
      isSentence?: boolean;
    };

/** The editor for one or several values (`ValuesEditor`). */
export type ValuesEditorKind = Extract<ValueEditor, { type: "values" }>;

/**
 * One way to give a value, where HA has several: a number or the value of an entity, a time or a
 * helper's, a state or everything but that state, a fixed value or a formula (actions).
 */
export type EditVariant = {
  key: string;
  label: string;
  editor: ValueEditor;
  /** Where the value goes; `not_to` instead of `to` for "everything but". */
  path: ConfigPath;
};

/** What clicking a chip edits: one value at one place in the config. */
export type ChipEdit = {
  path: ConfigPath;
  /** Shown above the editor, e.g. "Helligkeit". */
  title: string;
  editor: ValueEditor;
  /** The value now; undefined for a field that is not set yet. */
  value: unknown;
  /**
   * What HA takes while the field is not set. The editor starts with it, and leaves the field alone
   * when nothing was changed.
   */
  fallback?: unknown;
  /**
   * An own blueprint waits for this value (`ToDisplayFlowOptions.missingPaths`): the editor starts as
   * for a field that is not set, and "Übernehmen" takes also what it starts with ("Kein Versatz").
   */
  isAsked?: boolean;
  /** Optional fields can be removed again; required ones only changed. */
  isRemovable: boolean;
  /**
   * Removing is refused before the click, and why (greyed out with the reason): the last limit of a
   * numeric state, HA saves none without one (R36-6, 0.17.0).
   */
  keepReason?: "lastLimit";
  /** The same for any other reason, in its own words: a trigger ID a condition asks for (G2). */
  keepNote?: string;
  /** A line above the buttons: what follows the new value (the conditions of a trigger ID). */
  note?: string;
  /** Shown when pointing at that line: every name it shortened („und 2 weitere“). */
  noteTitle?: string;
  /** All ways to give this value, and which one it is now; `editor` and `path` are those of that one. */
  variants?: EditVariant[];
  variant?: string;
  /** The value is only a part of what the config gets at `path` (an offset next to its helper). */
  wrap?: (value: unknown) => unknown;
  /**
   * The value stands at `path` in an object that is written as a whole, at this place: more of it
   * follows the change (what HA noted about a medium goes with the old one, Fund 181).
   */
  whole?: { path: ConfigPath; write: (value: unknown) => unknown };
  /** About the IDs of the triggers (0.17.0, G2): what follows the value in the same change. */
  triggerId?: TriggerIdRole;
  /** A line about what is typed or picked right now; "" for none. Its room is kept while open. */
  liveNote?: (values: readonly string[]) => string;
  /**
   * HA sends the value with an action: the formula window says what happens when an entity the
   * formula reads is out (0.18).
   */
  isSent?: boolean;
  /** HA takes nothing but a number there: a state sent as it is ends the run while the entity is out. */
  isNumberOnly?: boolean;
  /** HA takes no word there, e.g. for yes/no or a time: a state sent as it is ends the run as well. */
  isWordRefused?: boolean;
  /** HA hands the result on unchecked (to a script): also an attribute that is not there right now. */
  isTakenAsIs?: boolean;
  /** HA works the formula out before the first step (a blueprint reads it as a variable). */
  isBeforeRun?: boolean;
  /**
   * Names only a run knows, each with what to call it: with one of them in the formula there is no
   * result to show yet (while a blueprint is filled in; `variables` says the same for an own one).
   */
  runNames?: ReadonlyMap<string, string>;
  /** HA does not describe the field, so a number typed in place of its formula is meant as one. */
  isUndescribed?: boolean;
  /** The variables a formula of a blueprint may read (the formula window). */
  variables?: FormulaVariables;
};

/** What the formula window has to know about the place of its formula. */
export type FormulaUse = Pick<
  ChipEdit,
  | "variables"
  | "isSent"
  | "isNumberOnly"
  | "isWordRefused"
  | "isTakenAsIs"
  | "isBeforeRun"
  | "runNames"
>;

/**
 * The variables a formula of a blueprint may read, each with the ingredient behind it (`names`). HA
 * knows them only in an automation made from the blueprint, so the window computes no result with
 * them. `isEarly`: the formula is a trigger's, computed before `variables` exist; an ingredient it
 * reads then takes only a fixed value, no helper (0.17.2, Fund 77), and the window says so before
 * "Übernehmen" (0.17.3, Fund 84).
 */
export type FormulaVariables = { names: ReadonlyMap<string, string>; isEarly: boolean };

/**
 * What follows an edit about trigger IDs: the picked triggers of an "Ausgelöst durch" get the ID
 * they still lack; a trigger's new ID goes into every "Ausgelöst durch" that asked for the old one
 * (`from`: its ID, or its number when it has none).
 */
export type TriggerIdRole =
  { kind: "condition" } | { kind: "trigger"; triggerPath: ConfigPath; from: string };

/** Where the IDs of the triggers are used besides the blocks shown (Session 108, findings 4, 7). */
export type TriggerIdUse = {
  /** Every formula of the flow, also outside its blocks (`variables`). */
  formulas: string[];
  /** The defaults of a blueprint's places: their steps are shown nowhere in the flow. */
  defaults: PlaceDefault[];
  /**
   * The places for own steps (conditions, actions) of an own blueprint automations use, by name:
   * the steps they put there ask for IDs by text and never follow (Session 109, gap 1).
   */
  ownStepsElsewhere?: string[];
  /**
   * Who asks for which ID in those places, by names, once the backend said it (0.17.3, Session 140):
   * then those automations are named instead of the general sentence.
   */
  ownAsks?: OwnAsk[];
};

/** The default of a blueprint's place, by the place's name. */
export type PlaceDefault = { name: string; value: unknown };

/** One piece of a block sentence: an entity, a named value, or plain text. */
export type BlockChip = {
  kind: "entity" | "value" | "text";
  /** Field name for values, e.g. "Für mindestens"; absent for entities and text. */
  label?: string;
  text: string;
  /** The names of an entity list, so a long one can show the first few and fold the rest. */
  items?: string[];
  /**
   * The ID of the one entity it names, when another active entity has the same full name: shown
   * small and grey after the name (0.17.3). A field of its own, never part of `text`: sentences,
   * folded lines and the IDs of triggers read `text`.
   */
  sameNameId?: string;
  /** The same for a list, beside `items`: the ID of each name another one has too, else null. */
  itemIds?: (string | null)[];
  /** Set when the value can be edited; read-only chips have none. */
  edit?: ChipEdit;
  /** A required value is not set yet; the chip shows the field name and asks for it. */
  isMissing?: boolean;
  /** Names an entity HA no longer has (check-up); shown in red. */
  isGone?: boolean;
  /** A place of a blueprint ingredient (0.17): its key; the chip shows the ingredient. */
  input?: string;
  /** A formula of a blueprint: the ingredients it reads, by key. */
  formula?: string[];
  /** The value is a formula (a template, 0.17 #7): how the chip reads it. */
  formulaLook?: FormulaLook;
  /** A value its action's target does not have as an option: the word shown, and that target. */
  optionGap?: { value: string; name: string };
  /**
   * The text names blocks by their sentences ("Ausgelöst durch", G2) or holds the data of an event:
   * a blueprint names its places in it, instead of making the whole chip one place.
   */
  isSentence?: boolean;
  /** A long text is shown cut, the whole of it on hover (the data of an event). */
  isCut?: boolean;
  /** It stands for a whole part of its block, given as one formula (0.17.0, G3). */
  whole?: WholePart;
  /** HomeAce has no editor for this field yet (0.17.0, G7): only shown, with the reason below. */
  lock?: FieldLock;
};

/** A part of a block that holds a mapping, for which HA also takes one formula. */
export type WholePart = "target" | "data" | "options";

/**
 * How a formula chip reads (0.17 #7): one of the two simple patterns as words ("Wert von [X]",
 * "[X] ist an"), or the formula itself. Red when it names an entity HA does not have.
 */
export type FormulaLook = {
  kind: "value" | "on" | "off" | "formula";
  /** The entity's name, for the two patterns. */
  name?: string;
  /** That entity's ID, when another active one has the same full name (0.17.3). */
  sameNameId?: string;
  /** Names an entity HA does not have (from the lookups, without asking HA). */
  hasUnknown: boolean;
};
