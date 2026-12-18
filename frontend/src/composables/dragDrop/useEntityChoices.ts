import { computed, nextTick, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { eventPlaceOf, useEventValueMenu } from "@/composables/flow/useEventValueMenu";
import { useEventValuePicker } from "@/composables/flow/useEventValuePicker";
import type { OpenMenuOptions } from "@/composables/flow/useFlowPopover";
import { useStateText } from "@/composables/texts/useStateText";
import { useEventValuesStore } from "@/stores/eventValuesStore";
import type {
  ChoiceOption,
  DisplayFlow,
  EditorCatalog,
  EntityOption,
  FlowChange,
} from "@/types/editor";
import { flashElement } from "@/utils/flash";
import { dropTargets, nextBlockId, type DropTarget } from "@/utils/flow/dropTargets";
import {
  entityFit,
  type ChoiceLabel,
  type EntityChoice,
  type EntityFit,
} from "@/utils/flow/entityBlocks";
import { choiceText, directChoiceOf } from "@/utils/flow/entityChoices";

export type EntityChoicesOptions = {
  flow: Ref<DisplayFlow | null>;
  catalog: Ref<EditorCatalog | null>;
  /** The flow's own menu (its popover), for the choices and "Wohin genau?". */
  openMenu: (options: OpenMenuOptions) => void;
  emitChange: (change: FlowChange) => void;
  /**
   * A blueprint place with steps of one kind only (`SlotLane`): an event's value cannot be
   * checked in a "Dann" there, so only its kind is offered (0.17.0, Fund 18, Leitstand B).
   */
  isLane?: boolean;
  /** The id a block has on the page, where it differs from its id in the flow (a lane's steps). */
  blockId?: (id: string) => string;
  /**
   * What shows the new block once it is in (its id on the page). By default it comes into view
   * and flashes; the tile of a place flashes itself instead, so nothing scrolls (0.17.0, Fund 36).
   */
  showNew?: (pageId: string) => void;
};

/** The new block comes into view, as little as it takes, and flashes so the eye finds it. */
function bringIntoView(pageId: string): void {
  void nextTick(() => {
    const block = document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(pageId)}"]`);
    block?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    flashElement(block);
  });
}

/** The list's own "+" button: the menus open there, like adding by hand. */
export function addButtonOf(list: HTMLElement): HTMLElement {
  const buttons = [...list.querySelectorAll<HTMLElement>(".add-block-button")];
  // "+ Sonst" / "+ Option N" (data-branch-add) stand in the block, not in a list: skip them.
  const own = buttons.find(
    (button) =>
      !button.hasAttribute("data-branch-add") && button.closest("[data-drop-key]") === list,
  );

  return own ?? list;
}

/**
 * What an entity becomes in a list of a flow and how it gets there: the lists that take blocks,
 * "Wohin genau?", the entity's choices ("Bewegung erkannt", "Einschalten" …) and the new block at
 * the end of the list. A drop onto the flow (`useFlowEntityDrop`), a click on a row of a place's
 * list and a drop on a place's tile (`SlotTileChoices`) share it.
 */
export function useEntityChoices(options: EntityChoicesOptions) {
  const {
    flow,
    catalog,
    openMenu,
    emitChange,
    isLane = false,
    blockId = (id: string): string => id,
    showNew = bringIntoView,
  } = options;
  const { t } = useI18n();
  const stateText = useStateText();
  const eventValues = useEventValuesStore();
  const eventMenu = useEventValueMenu();
  const valuePicker = useEventValuePicker({ flow, openMenu, send: emitChange });

  const targets = computed(() => (flow.value ? dropTargets(flow.value) : []));
  const targetOf = (key: string | null): DropTarget | undefined =>
    targets.value.find((target) => target.key === key);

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
    const lines = choices.map((target, index) => ({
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
      options: lines,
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
    const only = directChoiceOf(fit.choices);
    if (only) {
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
          valuePicker.offer({ entity, eventType: choice.eventStage.eventType, anchor });
          return;
        }
        insert({ target, choice });
      },
    });
  }

  /** The new block goes to the end of the list and shows itself (`showNew`). */
  function insert({ target, choice }: { target: DropTarget; choice: EntityChoice }): void {
    const id = nextBlockId(target);
    emitChange({ type: "insert", listPath: target.listPath, item: choice.item });
    showNew(blockId(id));
  }

  /**
   * What dropping the entity at the end of the list `listKey` does: the same choices, the same new
   * block (0.17.0, Fund 21). Always the end of the list itself; "Wohin genau?" is a question for
   * the drop onto the list. The menu opens at `anchor`, else at the list's own "+".
   */
  function appendTo({
    entity,
    listKey,
    list,
    anchor,
  }: {
    entity: EntityOption;
    listKey: string;
    list?: HTMLElement;
    anchor?: HTMLElement;
  }): void {
    const target = targetOf(listKey);
    const at = anchor ?? (list ? addButtonOf(list) : null);
    if (target && at) void offerChoices({ entity, target, anchor: at });
  }

  return { targets, targetOf, fitIn, askWhere, offerChoices, appendTo };
}
