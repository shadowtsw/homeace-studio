import { nextTick } from "vue";
import { useI18n } from "vue-i18n";

import { useStateText } from "@/composables/texts/useStateText";
import { useEventValuesStore } from "@/stores/eventValuesStore";
import { useToastStore } from "@/stores/toastStore";
import type { DisplayFlow, EntityOption, FlowChange } from "@/types/editor";
import { flashElement } from "@/utils/flash";
import { type EventPlace } from "@/utils/flow/entityBlocks";
import {
  checksOf,
  isEventTriggerFor,
  planEventCheck,
  type EventCheck,
} from "@/utils/flow/eventChecks";
import {
  combosOfType,
  keysOfEntity,
  keysOfType,
  sameCombo,
  sendsEventValues,
  type EventCombo,
} from "@/utils/flow/eventValues";

/** One line of the menu that asks for the value, in words neutral to both menus. */
export type ValueLine = {
  id: string;
  label: string;
  sub?: string;
  icon?: string;
  heading?: string;
  isNote?: boolean;
};

/** How long a drop waits for the history before its menu opens; it fills in later anyway. */
export const HISTORY_WAIT_MS = 1500;
/** The value name for which the menu speaks of a button ("Fehlt eine Taste?"). */
const BUTTON_KEY = "button";
/** Days of history the backend reads (`EVENT_HISTORY_DAYS`), for the lines while it loads. */
const HISTORY_DAYS = 10;

const PICK = { every: "every", later: "later", value: "v:" } as const;

/** A set of values as an id that stays the same whatever comes in later. */
const comboId = (combo: EventCombo): string =>
  `${PICK.value}${JSON.stringify(Object.entries(combo).sort(([a], [b]) => a.localeCompare(b)))}`;

/** Where a dropped event trigger goes: the flow's "Wenn", a wait in "Dann", or a blueprint place. */
export function eventPlaceOf({ root, isLane }: { root: string; isLane: boolean }): EventPlace {
  if (isLane) return "lane";
  return root === "trigger" ? "when" : "wait";
}

/**
 * The second step for a kind of event with values (0.17.0, Fund 18, form b): which value
 * ("Nur bei button ist up"), from HA's history and what comes live while the menu is open, or the
 * value typed in later, or every value. The pick becomes a trigger with HA's trigger ID and a
 * Wenn / Dann in "Dann"; both menus (dragging and the entity's context menu) use this.
 */
export function useEventValueMenu() {
  const { t } = useI18n();
  const store = useEventValuesStore();
  const toasts = useToastStore();
  const stateText = useStateText();

  /** Starts reading the history as soon as an event entity is dragged or its menu opens. */
  function prepare(entity: EntityOption | null): void {
    if (entity && sendsEventValues(entity)) void store.load(entity.entityId);
  }

  /** Waits a moment for the history, so the first menu knows which kinds bring values. */
  async function ready(entity: EntityOption): Promise<void> {
    if (!sendsEventValues(entity)) return;
    await Promise.race([
      store.load(entity.entityId),
      new Promise((resolve) => setTimeout(resolve, HISTORY_WAIT_MS)),
    ]);
  }

  /** HA's word for a kind of event, where it has one ("Einfachdruck"), else the kind itself. */
  function typeWord({ entity, eventType }: { entity: EntityOption; eventType: string }): string {
    return stateText({
      state: eventType,
      of: { entityIds: [entity.entityId], attribute: "event_type" },
    });
  }

  function valuesText(combo: EventCombo): string {
    return Object.entries(combo)
      .map(([key, value]) => t("flow.drop.eventValues.pair", { key, value }))
      .join(" · ");
  }

  /** The line under a combination: checked already, learned just now, or the hint of the first. */
  function comboSub(state: { isChecked: boolean; isLearned: boolean; isFirst: boolean }) {
    if (state.isChecked) return t("flow.drop.eventValues.checked");
    if (state.isLearned) return t("flow.drop.eventValues.learned");
    return state.isFirst ? t("flow.drop.eventValues.onlySub") : undefined;
  }

  /** The value names of this kind: seen, come live, else what the entity sends at all. */
  function keysFor({ entity, eventType }: { entity: EntityOption; eventType: string }): string[] {
    const history = store.historyOf(entity.entityId);
    const seen = keysOfType({ entity, history, eventType });
    if (seen.length > 0) return seen;
    const learned = store
      .learnedOf(entity.entityId)
      .filter((event) => event.eventType === eventType)
      .flatMap((event) => Object.keys(event.values));
    if (learned.length > 0) return [...new Set(learned)];

    return keysOfEntity({ entity, history });
  }

  /** The title of the second menu: "Living room dimmer Action · press_release". */
  function title({ entity, eventType }: { entity: EntityOption; eventType: string }): string {
    return `${entity.shortName} · ${typeWord({ entity, eventType })}`;
  }

  /** The lines, as they are right now; call again for what came in since. */
  function lines({
    entity,
    eventType,
    flow,
  }: {
    entity: EntityOption;
    eventType: string;
    flow: DisplayFlow | null;
  }): ValueLine[] {
    const { entityId } = entity;
    const history = store.historyOf(entityId);
    const status = store.statusOf(entityId);
    const keys = keysFor({ entity, eventType });
    const keysText = keys.join(", ");
    const combos = combosOfType({ history, learned: store.learnedOf(entityId), eventType });
    const checked = flow ? checkedCombos({ flow, entityId, eventType }) : [];

    // That a press now shows up here, the owner's idea (14.12.): first, seen without scrolling
    const result: ValueLine[] = [
      {
        id: "note:learn",
        label: keys.includes(BUTTON_KEY)
          ? t("flow.drop.eventValues.learnButton")
          : t("flow.drop.eventValues.learnOther"),
        icon: "mdi-gesture-tap",
        isNote: true,
      },
    ];
    if (status === "loading" && !history) {
      result.push({
        id: "note:loading",
        label: t("flow.drop.eventValues.loading", { days: HISTORY_DAYS }),
        icon: "mdi-progress-clock",
        isNote: true,
      });
    }
    combos.forEach(({ combo, isLearned }, index) => {
      const isChecked = checked.some((item) => sameCombo(item, combo));
      const sub = comboSub({ isChecked, isLearned, isFirst: index === 0 });
      result.push({
        id: comboId(combo),
        label: t("flow.drop.eventValues.only", { values: valuesText(combo) }),
        icon: isLearned ? "mdi-new-box" : "mdi-filter-check-outline",
        ...(sub ? { sub } : {}),
        ...(index === 0 ? { heading: t("flow.drop.eventValues.seen", { keys: keysText }) } : {}),
      });
    });
    if (keys.length > 0) {
      result.push({
        id: PICK.later,
        label: t("flow.drop.eventValues.later"),
        sub: t("flow.drop.eventValues.laterSub", { keys: keysText }),
        icon: "mdi-pencil-outline",
      });
    }
    result.push({
      id: PICK.every,
      label: t("flow.drop.eventValues.every", {
        keys: keysText || typeWord({ entity, eventType }),
      }),
      sub: t("flow.drop.eventValues.everySub"),
      icon: "mdi-select-all",
      heading: t("flow.drop.eventValues.withoutCheck"),
    });

    // Where the values come from, below everything
    const historyNote =
      status === "failed"
        ? t("flow.drop.eventValues.failed")
        : t("flow.drop.eventValues.history", { days: HISTORY_DAYS });
    result.push({ id: "note:history", label: historyNote, icon: "mdi-history", isNote: true });

    return result;
  }

  /** What a picked line asks for; null for a note or a line that is gone. */
  function checkOf({
    id,
    entity,
    eventType,
  }: {
    id: string;
    entity: EntityOption;
    eventType: string;
  }): EventCheck | null {
    if (id === PICK.every) return { kind: "every" };
    if (id === PICK.later) return { kind: "later", keys: keysFor({ entity, eventType }) };
    if (!id.startsWith(PICK.value)) return null;

    const combos = combosOfType({
      history: store.historyOf(entity.entityId),
      learned: store.learnedOf(entity.entityId),
      eventType,
    });
    const found = combos.find(({ combo }) => comboId(combo) === id);
    return found ? { kind: "combo", combo: found.combo } : null;
  }

  /**
   * Makes the pick: the changes go out one by one (each one through the flow's own way, so folded
   * blocks follow), then the new Wenn / Dann flashes and a message says what happened where.
   */
  function apply({
    flow,
    entity,
    eventType,
    check,
    send,
  }: {
    flow: DisplayFlow;
    entity: EntityOption;
    eventType: string;
    check: EventCheck;
    send: (change: FlowChange) => void;
  }): void {
    const plan = planEventCheck({
      flow,
      entityId: entity.entityId,
      eventType,
      check,
      name: entity.deviceName ?? entity.name,
    });
    const trigger = t("flow.drop.choice.eventType", { state: typeWord({ entity, eventType }) });

    if (plan.kind === "exists") {
      const key = plan.isTrigger ? "existsTrigger" : "existsCheck";
      toasts.show({ text: t(`flow.drop.eventValues.${key}`, { trigger }), tone: "info" });
      flash(plan.blockId);
      return;
    }

    for (const change of plan.changes) send(change);
    flash(plan.flashId);
    if (check.kind === "every") return;

    const values =
      check.kind === "combo"
        ? valuesText(check.combo)
        : t("flow.drop.eventValues.laterValues", { keys: check.keys.join(", ") });
    const added = plan.isTriggerNew ? `${t("flow.drop.eventValues.added", { trigger })} ` : "";
    toasts.show({ text: `${added}${t("flow.drop.eventValues.checks", { values })}` });
  }

  return { prepare, ready, title, lines, checkOf, apply, typeWord };
}

/** The values already checked in "Dann" for this entity and kind. */
function checkedCombos({
  flow,
  entityId,
  eventType,
}: {
  flow: DisplayFlow;
  entityId: string;
  eventType: string;
}): EventCombo[] {
  const trigger = flow.triggers.find((block) =>
    isEventTriggerFor({ raw: block.raw, entityId, eventType }),
  );
  const raw = trigger?.raw as Record<string, unknown> | undefined;
  const triggerId = typeof raw?.id === "string" ? raw.id : null;
  if (!triggerId) return [];

  return checksOf({ actions: flow.actions, triggerId, entityId }).map((item) => item.combo);
}

/** The new or found block comes into view and flashes, so the eye finds it. */
function flash(blockId: string): void {
  void nextTick(() => {
    const block = document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(blockId)}"]`);
    block?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    flashElement(block);
  });
}
