import { computed, nextTick, ref, watch, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import type {
  BlockSection,
  ChoiceOption,
  DisplayFlow,
  EditorCatalog,
  EntityOption,
  FlowChange,
} from "@/types/editor";
import { flashElement } from "@/utils/flash";
import {
  branchesOf,
  dropTargets,
  listsInside,
  nextBlockId,
  type DropTarget,
} from "@/utils/flow/dropTargets";
import {
  entityFit,
  type ChoiceLabel,
  type EntityChoice,
  type EntityFit,
} from "@/utils/flow/entityBlocks";

import {
  eventPlaceOf,
  useEventValueMenu,
  type ValueLine,
} from "@/composables/flow/useEventValueMenu";
import type { FlowFolds } from "@/composables/flow/useFlowFolds";
import type { OpenMenuOptions } from "@/composables/flow/useFlowPopover";
import { useStateText } from "@/composables/texts/useStateText";
import { useEventValuesStore } from "@/stores/eventValuesStore";
import type { StateText } from "@/utils/flow/stateWords";

import { DRAG_KIND, DROP_READY, refusalKeyOf, type DropZone } from "./useDragSession";
import { usePlainEntityDrag } from "./usePlainEntityDrag";

type FlowEntityDropOptions = {
  flow: Ref<DisplayFlow | null>;
  /** The open automation or script; dropping it into itself would loop. */
  selfId: Ref<string>;
  isEditable: Ref<boolean>;
  catalog: Ref<EditorCatalog | null>;
  /** The flow's own menu (FlowView's popover), for the choices and "Wohin genau?". */
  openMenu: (options: OpenMenuOptions) => void;
  emitChange: (change: FlowChange) => void;
  /** Folded blocks of the flow: resting on one while dragging opens it (0.17.0, Fund 16, F2). */
  folds?: Pick<FlowFolds, "dwellOver" | "endDwell">;
  /**
   * A blueprint place with steps of one kind only (`SlotLane`): an event's value cannot be
   * checked in a "Dann" there, so only its kind is offered (0.17.0, Fund 18, Leitstand B).
   */
  isLane?: boolean;
  /** The id a block has on the page, where it differs from its id in the flow (a lane's steps). */
  blockId?: (id: string) => string;
  /** What the sign says about the entry itself, where "Ein Eintrag kann nicht in sich selbst" is too general. */
  selfWhy?: () => string;
};

/** What the sign of a section says while an entity is dragged over the flow. */
export type DropSign = {
  text: string;
  isOk: boolean;
  /** The section itself cannot use the entity, but a list of another kind inside it can. */
  isInside?: boolean;
};

/**
 * Dropping a plain entity from the list onto a flow: the innermost list under the pointer wins
 * (a section, a branch inside it, or a list of another kind like the conditions of a Wenn block),
 * the section's sign says what happens or why it cannot, and a drop onto a section with branches
 * asks "Wohin genau?" first. Then the entity's choices ("Bewegung erkannt", "Einschalten" …), and
 * the new block goes to the end of that list.
 */
export function useFlowEntityDrop(options: FlowEntityDropOptions) {
  const {
    flow,
    selfId,
    isEditable,
    catalog,
    openMenu,
    emitChange,
    folds,
    isLane = false,
    blockId = (id: string): string => id,
  } = options;
  const { t } = useI18n();
  const stateText = useStateText();
  const drag = usePlainEntityDrag();
  const eventValues = useEventValuesStore();
  const eventMenu = useEventValueMenu();

  // An event entity with values: its history is read while it is still being dragged (Fund 18)
  watch(drag.dragged, (entity) => {
    if (entity && isEditable.value) eventMenu.prepare(entity);
  });

  /** What the entity can become in this list, knowing where it is and what it sent so far. */
  function fitIn({ entity, target }: { entity: EntityOption; target: DropTarget }): EntityFit {
    return entityFit({
      entity,
      section: target.section,
      catalog: catalog.value,
      place: eventPlaceOf({ root: target.root, isLane }),
      eventHistory: eventValues.historyOf(entity.entityId),
    });
  }

  /** The list under the pointer while dragging; the template marks it. */
  const hoverKey = ref<string | null>(null);
  /** The section whose words the chip at the pointer shows: its own sign steps aside. */
  const chipSection = ref<BlockSection | null>(null);
  const targets = computed(() => (flow.value ? dropTargets(flow.value) : []));

  const targetOf = (key: string | null): DropTarget | undefined =>
    targets.value.find((target) => target.key === key);

  function fits({ entity, target }: { entity: EntityOption; target: DropTarget }): boolean {
    if (entity.entityId === selfId.value) return false;

    return !("reason" in fitIn({ entity, target }));
  }

  /** Lists of another kind that take the dragged entity; the template marks them while it drags. */
  const openKeys = computed((): ReadonlySet<string> => {
    const entity = drag.dragged.value;
    if (!entity || !isEditable.value) return new Set();

    const open = targets.value.filter(
      (target) => target.section !== target.root && fits({ entity, target }),
    );
    return new Set(open.map((target) => target.key));
  });

  /** The sign of a section: what a drop does there, or why it cannot. Null while nothing drags. */
  function signFor(section: BlockSection): DropSign | null {
    const entity = drag.dragged.value;
    if (!entity || !isEditable.value) return null;

    if (entity.entityId === selfId.value) {
      return { text: options.selfWhy?.() ?? t("flow.drop.why.self"), isOk: false };
    }

    const fit = entityFit({ entity, section, catalog: catalog.value });
    const isInside = "reason" in fit;

    // A list inside it under the pointer
    const hovered = targetOf(hoverKey.value);
    if (hovered?.root === section && hovered.branch) {
      const { label, context } = hovered.branch;
      const what = t(`flow.drop.new.${hovered.section}`);
      const text = t("flow.drop.sign.branch", { what, branch: label, context });
      return { text, isOk: true, isInside };
    }

    // Why not, unless a list of another kind inside can use it
    if ("reason" in fit) {
      const inside = listsInside({ targets: targets.value, root: section });
      if (inside.some((target) => openKeys.value.has(target.key))) {
        return { text: t("flow.drop.sign.inside"), isOk: true, isInside: true };
      }
      return { text: t(`flow.drop.why.${fit.reason}`), isOk: false };
    }

    // A section with branches: then the user picks
    if (
      hovered?.root === section &&
      branchesOf({ targets: targets.value, root: section }).length > 0
    ) {
      return { text: t("flow.drop.sign.pick"), isOk: true };
    }

    return { text: t("flow.drop.sign.new", { what: t(`flow.drop.new.${section}`) }), isOk: true };
  }

  /** The drop list under the pointer, if an entity fits there. */
  function listAt(under: Element): { element: HTMLElement; target: DropTarget } | null {
    const element = under.closest<HTMLElement>("[data-drop-key]");
    const entity = drag.dragged.value;
    if (!element || !entity) return null;

    // A choose option shows two lists: its actions win, its conditions take what is no action
    const { dropKey, dropAlt } = element.dataset;
    const target = [dropKey, dropAlt]
      .map((key) => targetOf(key ?? null))
      .find((item) => item !== undefined && fits({ entity, target: item }));
    return target ? { element, target } : null;
  }

  /** The section under the pointer ("Wenn", "Dann" …), also where no list takes the entity. */
  function sectionAt(under: Element): BlockSection | null {
    const element = under.closest<HTMLElement>("[data-drop-section]");
    return (element?.dataset.dropSection as BlockSection | undefined) ?? null;
  }

  function leave(): void {
    hoverKey.value = null;
    chipSection.value = null;
    folds?.endDwell();
  }

  /**
   * Plain entities and entries (helpers, scripts …) alike. Over a list that takes it the chip says
   * what happens; elsewhere in a section it says in grey why not. Over the head of a section that
   * takes it, the section's own sign speaks.
   */
  const zone: DropZone = {
    // Its sections light up from the start (FlowView, SlotLane); the place as a whole says the same
    ready(dragged) {
      if (refusalKeyOf(dragged.kind)) return DROP_READY.no;
      const entity = drag.dragged.value;
      if (dragged.kind !== DRAG_KIND.entity && dragged.kind !== DRAG_KIND.entry) {
        return DROP_READY.none;
      }
      if (!entity || !isEditable.value) return DROP_READY.none;

      return targets.value.some((target) => fits({ entity, target }))
        ? DROP_READY.ok
        : DROP_READY.no;
    },
    over(dragged, point) {
      // A device of the fill list only goes into a tile, a blueprint only onto a folder
      const refusal = refusalKeyOf(dragged.kind);
      if (refusal) {
        leave();
        return { text: t(refusal), isOk: false, isSingle: true };
      }
      if (dragged.kind !== DRAG_KIND.entity && dragged.kind !== DRAG_KIND.entry) {
        leave();
        return null;
      }
      if (!drag.dragged.value || !isEditable.value) {
        leave();
        return null;
      }
      // A folded block under the pointer opens after a moment, so its branches take the drop
      folds?.dwellOver(point.element);
      const hit = listAt(point.element);
      hoverKey.value = hit?.target.key ?? null;
      const section = hit?.target.root ?? sectionAt(point.element);
      const sign = section ? signFor(section) : null;
      if (!section || !sign || (!hit && sign.isOk && !sign.isInside)) {
        chipSection.value = null;
        return null;
      }
      chipSection.value = section;
      return { text: sign.text, isOk: hit !== null, isSingle: true };
    },
    leave,
    drop(dragged, point) {
      if (dragged.kind !== DRAG_KIND.entity && dragged.kind !== DRAG_KIND.entry) {
        leave();
        return;
      }
      // Find the target before the marks go away
      const hit = listAt(point.element);
      const entity = drag.dragged.value;
      leave();
      drag.markDrop();
      if (!hit || !entity) return;

      // A section with branches: ask where exactly first
      const anchor = addButtonOf(hit.element);
      const branches = branchesOf({ targets: targets.value, root: hit.target.root });
      if (!hit.target.branch && branches.length > 0) {
        askWhere({ entity, choices: [hit.target, ...branches], anchor });
        return;
      }

      void offerChoices({ entity, target: hit.target, anchor });
    },
  };

  /** "Wohin genau?": the section's end or one of its branches, each with where it sits. */
  function askWhere({
    entity,
    choices,
    anchor,
  }: {
    entity: EntityOption;
    choices: DropTarget[];
    anchor: HTMLElement;
  }): void {
    const options = choices.map((target, index) => ({
      value: String(index),
      label: target.branch
        ? t("flow.drop.inBranch", { branch: target.branch.label })
        : t("flow.drop.atEnd"),
      sub: target.branch ? target.branch.context : t("flow.drop.atEndHint"),
      isSubPlain: true,
      icon: target.branch ? "mdi-subdirectory-arrow-right" : "mdi-arrow-collapse-down",
    }));

    openMenu({
      title: t("flow.drop.where", { name: entity.shortName }),
      options,
      anchor,
      onPick: (value) => {
        const target = choices[Number(value)];
        if (target) void offerChoices({ entity, target, anchor });
      },
    });
  }

  /**
   * One choice goes in at once; several get a menu ("Bewegung erkannt" / "Keine Bewegung mehr").
   * An event entity with values waits a moment for its history, and its menu fills in what comes
   * later; a kind with values asks next which value (Fund 18).
   */
  async function offerChoices({
    entity,
    target,
    anchor,
  }: {
    entity: EntityOption;
    target: DropTarget;
    anchor: HTMLElement;
  }): Promise<void> {
    if (target.section === "trigger") await eventMenu.ready(entity);
    const fit = fitIn({ entity, target });
    if ("reason" in fit) return;

    // One choice goes in at once, unless its second line says something to read
    const [only] = fit.choices;
    if (fit.choices.length === 1 && only && !only.isAsked && !only.eventStage) {
      insert({ target, choice: only });
      return;
    }

    const { entityId } = entity;
    const labelText = (label: ChoiceLabel): string => choiceText({ t, label, entityId, stateText });
    const choicesNow = (): EntityChoice[] => {
      const now = fitIn({ entity, target });
      return "choices" in now ? now.choices : [];
    };
    const choiceOptions = (): ChoiceOption[] => {
      const choices = choicesNow();
      const firstCommon = choices.findIndex((choice) => choice.isCommon);
      return choices.map((choice, index) => ({
        value: String(index),
        label: labelText(choice.label),
        ...(choice.sub ? { sub: labelText(choice.sub), isSubPlain: true } : {}),
        ...(index === firstCommon ? { heading: t("flow.drop.common") } : {}),
        ...(choice.isDisabled ? { isDisabled: true } : {}),
      }));
    };
    const title = target.branch ? `${entity.shortName} · ${target.branch.label}` : entity.shortName;

    openMenu({
      title,
      options: choiceOptions,
      anchor,
      onPick: (value) => {
        const choice = choicesNow()[Number(value)];
        if (!choice || choice.isDisabled) return;
        if (choice.eventStage) {
          offerValues({ entity, eventType: choice.eventStage.eventType, anchor });
          return;
        }
        insert({ target, choice });
      },
    });
  }

  /** The second step for a kind with values: which value, live while the menu is open (Fund 18). */
  function offerValues({
    entity,
    eventType,
    anchor,
  }: {
    entity: EntityOption;
    eventType: string;
    anchor: HTMLElement;
  }): void {
    openMenu({
      title: eventMenu.title({ entity, eventType }),
      options: () => eventMenu.lines({ entity, eventType, flow: flow.value }).map(toChoiceOption),
      anchor,
      onPick: (id) => {
        const check = eventMenu.checkOf({ id, entity, eventType });
        const current = flow.value;
        if (!check || !current) return;
        eventMenu.apply({ flow: current, entity, eventType, check, send: emitChange });
      },
    });
  }

  /** The new block goes to the end of the list; it flashes so the eye finds it. */
  function insert({ target, choice }: { target: DropTarget; choice: EntityChoice }): void {
    const id = nextBlockId(target);
    emitChange({ type: "insert", listPath: target.listPath, item: choice.item });

    void nextTick(() => {
      const block = document.querySelector<HTMLElement>(
        `[data-block-id="${CSS.escape(blockId(id))}"]`,
      );
      block?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      flashElement(block);
    });
  }

  /**
   * A click on a row of the list does what dropping it at the end of the list `listKey` does:
   * the same choices, the same new block (0.17.0, Fund 21). Always the end of the list itself;
   * "Wohin genau?" is a question for the drop only.
   */
  function appendTo({
    entity,
    listKey,
    list,
  }: {
    entity: EntityOption;
    listKey: string;
    list: HTMLElement;
  }): void {
    const target = targetOf(listKey);
    if (!target || !isEditable.value) return;
    void offerChoices({ entity, target, anchor: addButtonOf(list) });
  }

  return { hoverKey, chipSection, openKeys, signFor, zone, offerChoices, appendTo, targets };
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

/** A line of the value menu as an option of the flow's menu. */
function toChoiceOption(line: ValueLine): ChoiceOption {
  return {
    value: line.id,
    label: line.label,
    ...(line.sub ? { sub: line.sub, isSubPlain: true } : {}),
    ...(line.icon ? { icon: line.icon } : {}),
    ...(line.heading ? { heading: line.heading } : {}),
    ...(line.isNote ? { isNote: true } : {}),
  };
}

/** The list's own "+" button: the menus open there, like adding by hand. */
function addButtonOf(list: HTMLElement): HTMLElement {
  const buttons = [...list.querySelectorAll<HTMLElement>(".add-block-button")];
  const own = buttons.find((button) => button.closest("[data-drop-key]") === list);

  return own ?? list;
}
