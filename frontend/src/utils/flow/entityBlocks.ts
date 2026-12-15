import type { BlockSection, EditorCatalog, EntityOption } from "@/types/editor";

import { newBlock } from "./blockTypes";
import { knowledgeOf, sendsEventValues, type EventValueHistory } from "./eventValues";
import { DOMAIN_STATES } from "./stateSuggestions";

type Raw = Record<string, unknown>;

/**
 * A text for a choice: an i18n key below `flow.drop.choice` with params, or a name from HA. A `state`
 * goes into the text as well, in HA's words.
 */
export type ChoiceLabel =
  | {
      key: string;
      params?: Record<string, string>;
      state?: string;
      /** The state is the value of this attribute (an event's kind, `event_type`). */
      attribute?: string;
    }
  | { text: string };

/** One thing a dropped entity can become in a section, with the new block's config. */
export type EntityChoice = {
  label: ChoiceLabel;
  item: Raw;
  sub?: ChoiceLabel;
  /** Not one of the obvious ones, but also often used; listed below them under a heading. */
  isCommon?: boolean;
  /**
   * Its second line says something the user should read (an older HA cannot do more): a menu shows
   * it even when it is the only choice.
   */
  isAsked?: boolean;
  /** Shown in grey and not to be picked; `sub` says why. */
  isDisabled?: boolean;
  /**
   * A kind of event with values (0.17.0, Fund 18): picking it asks next which value ("Nur bei
   * button ist up"), instead of adding a block at once.
   */
  eventStage?: { eventType: string };
};

/** What an entity can become in a section, or why it does not fit (key below `flow.drop.why`). */
export type EntityFit = { choices: EntityChoice[] } | { reason: string };

/** Device classes that mean "someone is there or moving". */
const MOTION_CLASSES = new Set(["motion", "occupancy", "presence", "moving"]);
/** Device classes of contacts that open and close. */
const OPENING_CLASSES = new Set(["door", "window", "opening", "garage_door"]);
/** Domains whose states are plainly on and off. */
const ON_OFF_DOMAINS = new Set([
  "light",
  "switch",
  "fan",
  "input_boolean",
  "siren",
  "humidifier",
  "automation",
  "script",
]);
/** Domains that report where someone is. */
const PRESENCE_DOMAINS = new Set(["person", "device_tracker"]);
/** Domains with a number as their state. */
const NUMBER_DOMAINS = new Set(["sensor", "number", "input_number", "counter"]);
/** Domains whose state is only the time they last fired: they trigger, but have nothing to check. */
const MOMENT_DOMAINS = new Set(["scene", "button", "input_button", "event"]);
/** Event entities: a button press, a doorbell …; the state is when, `event_type` what came. */
const EVENT_DOMAIN = "event";
const EVENT_TYPE = "event_type";
/** HA's trigger for chosen kinds of events of an event entity (HA 2026.4 on, for all from 2026.7). */
export const EVENT_RECEIVED = "event.received";
/** At most this many kinds one by one; the block's chip "Ereignistyp" still offers all. */
export const EVENT_CHOICES_MAX = 40;
/** Longer kinds are not offered, like the list cuts them (finding 11); no device sends such. */
const EVENT_TYPE_MAX_LENGTH = 100;
/** States a device only passes through; not worth a choice. */
const PASSING_STATES = new Set(["opening", "closing", "locking", "unlocking", "jammed"]);
/**
 * States that are no real change: the device dropped out, or has no state yet. A state trigger
 * without a target fires on them too, so a button would "press itself" when its device restarts.
 */
const NOT_REAL_STATES = ["unavailable", "unknown"];

/**
 * A state trigger for any real change of the entity: never on dropping out or coming back. With
 * `not_from`/`not_to` set, HA also ignores changes of attributes alone.
 */
function anyRealChange(entityId: string): Raw {
  return {
    trigger: "state",
    entity_id: entityId,
    not_from: [...NOT_REAL_STATES],
    not_to: [...NOT_REAL_STATES],
  };
}

/** What a device can be told to do, in the order offered. Only those HA describes are shown. */
const ACTIONS_BY_DOMAIN: Record<string, string[]> = {
  light: ["light.turn_on", "light.turn_off", "light.toggle"],
  switch: ["switch.turn_on", "switch.turn_off", "switch.toggle"],
  fan: ["fan.turn_on", "fan.turn_off"],
  input_boolean: ["input_boolean.turn_on", "input_boolean.turn_off", "input_boolean.toggle"],
  cover: ["cover.open_cover", "cover.close_cover", "cover.stop_cover"],
  valve: ["valve.open_valve", "valve.close_valve"],
  climate: ["climate.set_temperature", "climate.turn_off"],
  media_player: ["media_player.media_play", "media_player.media_pause", "media_player.turn_off"],
  lock: ["lock.lock", "lock.unlock"],
  vacuum: ["vacuum.start", "vacuum.return_to_base"],
  scene: ["scene.turn_on"],
  automation: ["automation.trigger", "automation.turn_on", "automation.turn_off"],
  button: ["button.press"],
  input_button: ["input_button.press"],
  input_number: ["input_number.set_value"],
  input_select: ["input_select.select_option"],
  input_text: ["input_text.set_value"],
  input_datetime: ["input_datetime.set_datetime"],
  counter: ["counter.increment", "counter.decrement", "counter.reset"],
  timer: ["timer.start", "timer.cancel"],
  alarm_control_panel: [
    "alarm_control_panel.alarm_arm_away",
    "alarm_control_panel.alarm_arm_night",
    "alarm_control_panel.alarm_disarm",
  ],
};

type StateKind = "motion" | "opening" | "onOff" | "presence" | "other";

function stateKindOf(entity: EntityOption): StateKind {
  const deviceClass = entity.deviceClass ?? "";

  if (entity.domain === "binary_sensor" && MOTION_CLASSES.has(deviceClass)) return "motion";
  if (entity.domain === "binary_sensor" && OPENING_CLASSES.has(deviceClass)) return "opening";
  if (entity.domain === "cover" || entity.domain === "valve") return "opening";
  if (ON_OFF_DOMAINS.has(entity.domain) || entity.domain === "binary_sensor") return "onOff";
  if (PRESENCE_DOMAINS.has(entity.domain)) return "presence";

  return "other";
}

/** A measured value (temperature, power …) rather than a state like on/off. */
function isNumeric(entity: EntityOption): boolean {
  const hasNumber = entity.state.trim() !== "" && !Number.isNaN(Number(entity.state));

  return NUMBER_DOMAINS.has(entity.domain) && entity.options === null && hasNumber;
}

/** The states worth offering: the entity's own options, else the usual ones of its domain. */
function statesOf(entity: EntityOption): string[] {
  const usual = entity.options ?? DOMAIN_STATES[entity.domain] ?? [];

  return usual.filter((state) => !PASSING_STATES.has(state));
}

/** Words for the usual states (key below `flow.drop.choice`), per kind and state. */
const TRIGGER_WORD: Record<StateKind, Record<string, string>> = {
  motion: { on: "motionOn", off: "motionOff" },
  opening: { on: "opens", off: "closes", open: "opens", closed: "closes" },
  onOff: { on: "turnsOn", off: "turnsOff" },
  presence: { home: "comesHome", not_home: "leaves" },
  other: {},
};
const CONDITION_WORD: Record<StateKind, Record<string, string>> = {
  motion: { on: "isMotion", off: "isNoMotion" },
  opening: { on: "isOpen", off: "isClosed", open: "isOpen", closed: "isClosed" },
  onOff: { on: "isOn", off: "isOff" },
  presence: { home: "isHome", not_home: "isAway" },
  other: {},
};

function stateLabel({
  words,
  state,
  fallback,
}: {
  words: Record<string, string>;
  state: string;
  fallback: string;
}): ChoiceLabel {
  const key = words[state];

  return key ? { key } : { key: fallback, state };
}

/** Long enough to mean "still", short enough to be useful; one click on the chip changes it. */
const WHILE_MINUTES = 5;
const A_WHILE = { hours: 0, minutes: WHILE_MINUTES, seconds: 0 };

/** The state worth waiting in, per kind and domain: no motion, open, on, away. */
function whileState(entity: EntityOption): { key: string; state: string } | null {
  // "On" for an automation only means it is not switched off
  if (entity.domain === "automation") return null;

  switch (stateKindOf(entity)) {
    case "motion":
      return { key: "motionOffFor", state: "off" };
    case "opening":
      return { key: "openFor", state: entity.domain === "binary_sensor" ? "on" : "open" };
    case "onOff":
      return { key: "onFor", state: "on" };
    case "presence":
      return { key: "awayFor", state: "not_home" };
    case "other":
      return null;
  }
}

/**
 * Triggers that are no state of their own, but used all the time: any change, a state that lasts a
 * while, and a device that cannot be reached any more (owner, F22).
 */
function commonTriggers(entity: EntityOption): EntityChoice[] {
  const entityId = entity.entityId;
  const params = { minutes: String(WHILE_MINUTES) };
  const common: EntityChoice[] = [
    {
      isCommon: true,
      label: { key: "stateChanges" },
      sub: { key: "stateChangesSub" },
      item: anyRealChange(entityId),
    },
  ];

  const lasting = whileState(entity);
  if (isNumeric(entity)) {
    common.push({
      isCommon: true,
      label: { key: "aboveFor", params },
      item: {
        trigger: "numeric_state",
        entity_id: entityId,
        above: Number(entity.state),
        for: { ...A_WHILE },
      },
    });
  } else if (lasting) {
    common.push({
      isCommon: true,
      label: { key: lasting.key, params },
      item: { trigger: "state", entity_id: entityId, to: lasting.state, for: { ...A_WHILE } },
    });
  }

  return [...common, ...unavailableChoice(entity)];
}

/** A device that cannot be reached for a while; a helper cannot drop out, so it gets none. */
function unavailableChoice(entity: EntityOption): EntityChoice[] {
  if (entity.deviceId === null) return [];

  return [
    {
      isCommon: true,
      label: { key: "unavailableFor", params: { minutes: String(WHILE_MINUTES) } },
      item: {
        trigger: "state",
        entity_id: entity.entityId,
        to: "unavailable",
        for: { ...A_WHILE },
      },
    },
  ];
}

/**
 * Where an event trigger goes (0.17.0, Fund 18): the flow's own "Wenn" can be checked in its "Dann";
 * a wait for a trigger (`condition: trigger` asks for the flow's trigger, not the wait's) and a
 * blueprint place with triggers only cannot.
 */
export type EventPlace = "when" | "wait" | "lane";

/** The kinds of events an entity lists, in HA's order: short ones, each once, at most a few. */
function eventTypesOf(entity: EntityOption): { types: string[]; left: number } {
  const listed = entity.attributeValues?.[EVENT_TYPE] ?? [];
  const usable = [
    ...new Set(listed.filter((type) => type !== "" && type.length <= EVENT_TYPE_MAX_LENGTH)),
  ];
  const types = usable.slice(0, EVENT_CHOICES_MAX);

  return { types, left: new Set(listed).size - types.length };
}

/**
 * An event entity (a remote's buttons, a doorbell): one choice per kind of event, as HA's trigger
 * "Ereignis empfangen" with that kind (Fund 13), and any event below them. An older HA without that
 * trigger only gets any event, and the menu says why.
 */
function eventTriggerChoices({
  entity,
  catalog,
  place,
  history,
}: {
  entity: EntityOption;
  catalog: EditorCatalog | null;
  place: EventPlace;
  history: EventValueHistory | null;
}): EntityChoice[] {
  const entityId = entity.entityId;
  const { types, left } = eventTypesOf(entity);
  const isReceivedKnown = !catalog || EVENT_RECEIVED in catalog.triggers;
  const withValues = sendsEventValues(entity);
  const byKind: EntityChoice[] = isReceivedKnown
    ? types.map((type) => ({
        label: { key: "eventType", state: type, attribute: EVENT_TYPE },
        item: {
          trigger: EVENT_RECEIVED,
          target: { entity_id: entityId },
          options: { [EVENT_TYPE]: [type] },
        },
        ...(withValues ? valueStage({ entity, history, eventType: type, place }) : {}),
      }))
    : [];
  // Where a value cannot be checked, the user still reads why
  if (withValues && byKind.length > 0 && place !== "when") {
    byKind.push({
      label: { key: "eventValueOnly" },
      sub: { key: place === "wait" ? "eventValueOnlyWait" : "eventValueOnlyLane" },
      item: {},
      isDisabled: true,
    });
  }

  const isTooOld = !isReceivedKnown && types.length > 0;
  const any: EntityChoice = {
    label: { key: "anyEvent" },
    sub: {
      key: anyEventSub({ isTooOld, left: byKind.length > 0 ? left : 0 }),
      params: { count: String(left) },
    },
    item: anyRealChange(entityId),
    ...(byKind.length > 0 ? { isCommon: true } : {}),
    ...(isTooOld ? { isAsked: true } : {}),
  };

  return [...byKind, any, ...unavailableChoice(entity)];
}

/**
 * A kind of an entity that sends values (Fund 18): in the flow's "Wenn" one with values, and one
 * never seen, ask next which value; one that came without values goes in at once. Elsewhere the
 * trigger goes in at once and says it comes for every value.
 */
function valueStage({
  entity,
  history,
  eventType,
  place,
}: {
  entity: EntityOption;
  history: EventValueHistory | null;
  eventType: string;
  place: EventPlace;
}): Pick<EntityChoice, "sub" | "eventStage"> {
  const knowledge = knowledgeOf({ entity, history, eventType });
  const keys = knowledgeKeys({ entity, history, eventType });
  if (knowledge === "plain") return { sub: { key: "eventPlain" } };
  if (place !== "when") {
    return knowledge === "values" ? { sub: { key: "eventEvery", params: { keys } } } : {};
  }

  return {
    sub: knowledge === "values" ? { key: "eventAsks", params: { keys } } : { key: "eventNever" },
    eventStage: { eventType },
  };
}

/** The value names of a kind, for a line: "button", "direction, speed". */
function knowledgeKeys({
  entity,
  history,
  eventType,
}: {
  entity: EntityOption;
  history: EventValueHistory | null;
  eventType: string;
}): string {
  const seen = history?.types.find((type) => type.eventType === eventType)?.keys ?? [];
  const keys = seen.length > 0 ? seen : Object.keys(entity.eventValues ?? {});

  return keys.join(", ");
}

/** The second line of "Beliebiges Ereignis": why no kinds are offered, or that some are left out. */
function anyEventSub({ isTooOld, left }: { isTooOld: boolean; left: number }): string {
  if (isTooOld) return "eventsLater";
  return left > 0 ? "moreEventTypes" : "anyEventSub";
}

/** One obvious trigger goes in at once; where there is a menu anyway, the common ones join it. */
function triggerChoices({
  entity,
  catalog,
  place,
  history,
}: {
  entity: EntityOption;
  catalog: EditorCatalog | null;
  place: EventPlace;
  history: EventValueHistory | null;
}): EntityChoice[] {
  if (entity.domain === EVENT_DOMAIN) {
    return eventTriggerChoices({ entity, catalog, place, history });
  }

  const obvious = obviousTriggers(entity);

  return obvious.length > 1 ? [...obvious, ...commonTriggers(entity)] : obvious;
}

function obviousTriggers(entity: EntityOption): EntityChoice[] {
  const entityId = entity.entityId;
  const value = Number(entity.state);

  // A measured value: over or under a limit, starting at what it shows right now
  if (isNumeric(entity)) {
    return [
      {
        label: { key: "above" },
        item: { trigger: "numeric_state", entity_id: entityId, above: value },
      },
      {
        label: { key: "below" },
        item: { trigger: "numeric_state", entity_id: entityId, below: value },
      },
    ];
  }

  // A scene or a button: it fires, that is all
  if (MOMENT_DOMAINS.has(entity.domain)) {
    return [{ label: { key: "fires" }, item: anyRealChange(entityId) }];
  }

  // Known states, else "changes" in any way
  const states = statesOf(entity);
  if (states.length === 0) {
    return [{ label: { key: "changes" }, item: anyRealChange(entityId) }];
  }

  const words = TRIGGER_WORD[stateKindOf(entity)];
  return states.map((state) => ({
    label: stateLabel({ words, state, fallback: "changesTo" }),
    item: { trigger: "state", entity_id: entityId, to: state },
  }));
}

function conditionChoices(entity: EntityOption): EntityChoice[] {
  const entityId = entity.entityId;
  const value = Number(entity.state);

  if (isNumeric(entity)) {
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

  // Without known states, the state it has right now
  const known = statesOf(entity);
  const states = known.length > 0 ? known : [entity.state].filter(Boolean);
  const words = CONDITION_WORD[stateKindOf(entity)];

  return states.map((state) => ({
    label: stateLabel({ words, state, fallback: "isState" }),
    item: { condition: "state", entity_id: entityId, state },
  }));
}

/** The action that starts a script without waiting for it (HA calls it "Einschalten"). */
export const SCRIPT_START_ACTION = "script.turn_on";

/**
 * A script: run it and wait (a direct call, as HA's own editor adds a script), or start it and go
 * on at once. The direct call needs no catalog entry, so a script created a moment ago works too.
 */
function scriptChoices({
  entity,
  catalog,
}: {
  entity: EntityOption;
  catalog: EditorCatalog | null;
}): EntityFit {
  const key = entity.scriptKey ?? entity.entityId.slice(entity.entityId.indexOf(".") + 1);
  const run: EntityChoice = {
    label: { key: "runScript" },
    sub: { key: "runScriptSub" },
    item: { action: `script.${key}` },
  };
  const isStartDescribed = !catalog || SCRIPT_START_ACTION in catalog.actions;
  if (!isStartDescribed) return { choices: [run] };

  const name = catalog?.actions[SCRIPT_START_ACTION]?.name ?? SCRIPT_START_ACTION;
  const startTemplate = { key: SCRIPT_START_ACTION, label: name, icon: "", isClassic: false };
  const start: EntityChoice = {
    label: { key: "startScript" },
    sub: { key: "startScriptSub" },
    item: {
      ...newBlock({ section: "action", type: startTemplate, catalog }),
      target: { entity_id: entity.entityId },
    },
  };

  return { choices: [run, start] };
}

function actionChoices({
  entity,
  catalog,
}: {
  entity: EntityOption;
  catalog: EditorCatalog | null;
}): EntityFit {
  if (entity.domain === "script") return scriptChoices({ entity, catalog });

  // Sensors only report
  const keys = ACTIONS_BY_DOMAIN[entity.domain] ?? [];
  if (keys.length === 0) {
    if (entity.domain === "binary_sensor") return { reason: "sensor" };
    if (NUMBER_DOMAINS.has(entity.domain)) return { reason: "measure" };
    return { reason: "noAction" };
  }

  // Only what HA describes, named the way HA names it; the block gets HA's defaults
  const described = catalog ? keys.filter((key) => key in catalog.actions) : keys;
  if (described.length === 0) return { reason: "noAction" };

  return {
    choices: described.map((key) => {
      const name = catalog?.actions[key]?.name ?? key;
      const block = newBlock({
        section: "action",
        type: { key, label: name, icon: "", isClassic: false },
        catalog,
      });

      return { label: { text: name }, item: { ...block, target: { entity_id: entity.entityId } } };
    }),
  };
}

export type EntityFitOptions = {
  entity: EntityOption;
  section: BlockSection;
  catalog: EditorCatalog | null;
  /** Where a trigger goes; the flow's own "Wenn" when left out. */
  place?: EventPlace;
  /** What HA's history says an event entity sent (Fund 18); null while unknown. */
  eventHistory?: EventValueHistory | null;
};

/**
 * What a plain entity can become when it is dropped on a section of a flow: a motion sensor on
 * "Wenn" offers "Bewegung erkannt" / "Keine Bewegung mehr", a light on "Dann" HA's "Einschalten" …
 * Sensors cannot be told to do anything; they say why instead. A disabled entity goes nowhere
 * (HA does not load it); it may still be dragged onto a folder (0.17.0, Fund 8).
 */
export function entityFit({
  entity,
  section,
  catalog,
  place = "when",
  eventHistory = null,
}: EntityFitOptions): EntityFit {
  if (entity.isDisabled) return { reason: "disabled" };
  if (section === "trigger") {
    return { choices: triggerChoices({ entity, catalog, place, history: eventHistory }) };
  }
  if (section === "condition") {
    // An event's values are checked in "Dann", never here: it would hold for every trigger
    if (sendsEventValues(entity)) return { reason: "eventCondition" };
    // A scene, a button or an event only knows when it last fired; there is nothing to check
    if (MOMENT_DOMAINS.has(entity.domain)) return { reason: "noCondition" };
    return { choices: conditionChoices(entity) };
  }

  return actionChoices({ entity, catalog });
}

/** Device kinds a scene can hold (the same as "+ Gerät hinzufügen" offers). */
export const SCENE_DOMAINS = ["light", "switch", "cover", "climate", "fan", "media_player"];

/** Why an entity cannot go into a scene (key below `flow.drop.why`), or null when it can. */
export function sceneMisfit(entity: EntityOption): string | null {
  if (entity.isDisabled) return "disabled";
  if (SCENE_DOMAINS.includes(entity.domain)) return null;
  if (entity.domain === "binary_sensor") return "sceneSensor";
  if (NUMBER_DOMAINS.has(entity.domain)) return "sceneMeasure";

  return "sceneOther";
}
