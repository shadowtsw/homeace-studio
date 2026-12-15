import { computed, nextTick, type ComputedRef, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import type FlowView from "@/components/flow/FlowView.vue";
import { EXTRA_PREFIX, type BlockExtras } from "@/composables/flow/useFlowPopover";
import {
  defaultSteps,
  ingredientsUsedBy,
  onlyUsedIn,
  slotKeyOfStep,
} from "@/core/blueprints/recipe/ownEdit";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { valueAt } from "@/core/blueprints/import/tree";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useOwnBlueprintStore, type OwnDraft } from "@/stores/ownBlueprintStore";
import { useToastStore } from "@/stores/toastStore";
import type {
  AddTarget,
  ChoiceOption,
  ConfigPath,
  DisplayBlock,
  DisplayFlow,
} from "@/types/editor";
import { markedFlow } from "@/utils/blueprints/recipeFlow";
import { slotNameFor, type SlotNameWords } from "@/utils/blueprints/slotNames";
import { flashElement } from "@/utils/flash";
import { plainCopy } from "@/utils/plainCopy";

/** What RecipeView's flow view offers to the recipe around it. */
type FlowViewApi = Pick<InstanceType<typeof FlowView>, "openMenu" | "close">;

/** The lines this adds to the block menu and the type picker. */
const SLOT_ACTION = {
  /** "Zum Platz für eigene Schritte machen": this step. */
  one: `${EXTRA_PREFIX}slot`,
  /** "Alle N Schritte von hier zum Platz machen": the whole branch. */
  all: `${EXTRA_PREFIX}slotAll`,
  /** "Wieder zu festen Schritten machen". */
  back: `${EXTRA_PREFIX}unslot`,
  /** "+ Aktion → Platz für eigene Schritte". */
  add: `${EXTRA_PREFIX}place`,
} as const;

/** The second question: what an automation that sets nothing gets. */
const DEFAULT_CHOICE = { empty: "empty", keep: "keep" } as const;

export type OwnSlotsOptions = {
  /** The own blueprint being edited; none while only looking or filling in. */
  draft: () => OwnDraft | null | undefined;
  recipe: () => Recipe;
  root: Ref<HTMLElement | null>;
  flowView: Ref<FlowViewApi | null>;
  displayFlow: ComputedRef<DisplayFlow | null>;
  marked: Ref<string | null>;
  /** Steps in words, for a default ("„Skript … ausführen“"), and titles put the same way. */
  words: { stepsText: (steps: unknown[]) => string; titlesText: (titles: string[]) => string };
};

/**
 * Places for own steps in an own blueprint (0.17-Fund 15, dummy version 89): a step (or every step
 * of a branch) becomes a place, empty by default (B) or with the steps as its default on purpose
 * (C); "+ Aktion" adds an empty one (A); a place becomes fixed steps again. Everything goes through
 * the draft, so "Verwerfen" takes it back.
 */
export function useOwnSlots({
  draft,
  recipe: liveRecipe,
  root,
  flowView,
  displayFlow,
  marked,
  words: { stepsText, titlesText },
}: OwnSlotsOptions) {
  const { t } = useI18n();
  const own = useOwnBlueprintStore();
  // A plain copy: the recipe is reactive, and the core copies with structuredClone
  const recipe = (): Recipe => plainCopy(liveRecipe());
  const blueprints = useBlueprintsStore();
  const toasts = useToastStore();

  const nameWords: SlotNameWords = {
    button: ({ number, press }) =>
      t("blueprints.own.slot.name.button", {
        number,
        press: t(`blueprints.own.slot.name.press.${press}`),
      }),
    fallback: (number) => t("blueprints.own.slot.name.fallback", { number }),
    numbered: ({ name, number }) => t("blueprints.own.sameName.numbered", { name, number }),
  };

  const quoted = (name: string): string => t("blueprints.own.quoted", { name });

  /** The blocks of one list of the flow view, in their order. */
  function blocksOf(listPath: ConfigPath): DisplayBlock[] {
    const wanted = listPath.join(".");
    const found: DisplayBlock[] = [];
    const visit = (block: DisplayBlock): void => {
      if (block.position.listPath.join(".") === wanted) found.push(block);
      for (const branch of block.branches) branch.blocks.forEach(visit);
    };
    const flow = displayFlow.value;
    if (flow) [...flow.triggers, ...flow.conditions, ...flow.actions].forEach(visit);
    return found;
  }

  /** Automations on the saved blueprint itself (not on a frozen copy). */
  function usersOf(current: OwnDraft): number {
    const target = current.target;
    if (!target) return 0;
    const row = blueprints.allRows.find(
      (item) => item.domain === target.domain && item.path === target.path,
    );
    return row?.users.length ?? 0;
  }

  /** The block at a path lights up briefly once the flow view shows it. */
  function showBlock(blockId: string): void {
    void nextTick(() => {
      const block = root.value?.querySelector<HTMLElement>(
        `[data-block-id="${CSS.escape(blockId)}"]`,
      );
      block?.scrollIntoView({ block: "nearest" });
      flashElement(block ?? null);
    });
  }

  // ---- The block menu ----

  function placeOptions(block: DisplayBlock, current: OwnDraft): ChoiceOption[] {
    const ingredient = recipe().ingredients.find((item) => item.key === block.slot);
    // Own conditions as a place come with 0.17.1 (F5): only places for steps change here
    if (!ingredient || ingredient.selector.kind !== "action") return [];
    const back = defaultSteps(ingredient);
    const users = usersOf(current);
    const sub = [
      back.length > 0
        ? t("blueprints.own.slot.backSteps", { steps: stepsText(back) })
        : t("blueprints.own.slot.backEmpty"),
      users > 0 ? t("blueprints.own.slot.backUsers", { count: users }, users) : "",
    ]
      .filter(Boolean)
      .join(" ");
    return [
      {
        value: SLOT_ACTION.back,
        label: t("blueprints.own.slot.back"),
        icon: "mdi-playlist-remove",
        sub,
        isSubPlain: true,
      },
    ];
  }

  function stepOptions(block: DisplayBlock): ChoiceOption[] {
    if (block.section !== "action") return [];
    const gone = onlyUsedIn(recipe(), block.id);
    const options: ChoiceOption[] = [
      {
        value: SLOT_ACTION.one,
        label: t("blueprints.own.slot.make"),
        icon: "mdi-playlist-plus",
        sub:
          gone.length > 0
            ? t(
                "blueprints.own.removeNote",
                { names: gone.map((item) => quoted(item.name)).join(", ") },
                gone.length,
              )
            : t("blueprints.own.slot.makeSub"),
        isSubPlain: true,
      },
    ];
    // A branch with several steps can become one place as a whole
    const { listPath } = block.position;
    const list = valueAt(recipe().flow, listPath.join("."));
    const steps = Array.isArray(list) ? list : [];
    const hasPlace = steps.some((step) => slotKeyOfStep(recipe(), step) !== null);
    if (listPath.length > 1 && steps.length > 1 && !hasPlace) {
      options.push({
        value: SLOT_ACTION.all,
        label: t("blueprints.own.slot.makeAll", { count: steps.length }),
        icon: "mdi-playlist-plus",
        sub: t("blueprints.own.slot.makeAllSub"),
        isSubPlain: true,
      });
    }
    return options;
  }

  /** The second question at the same place: empty (standard) or the steps as the default. */
  function askDefault({
    block,
    isWhole,
    anchor,
  }: {
    block: DisplayBlock;
    isWhole: boolean;
    anchor: HTMLElement;
  }): void {
    const current = draft();
    if (!current) return;
    const { listPath, index } = block.position;
    const list = valueAt(recipe().flow, listPath.join("."));
    const all = Array.isArray(list) ? list : [];
    const from = isWhole ? 0 : index;
    const count = isWhole ? all.length : 1;
    const steps = all.slice(from, from + count);
    const titles = isWhole ? blocksOf(listPath).map((item) => item.title) : [block.title];
    const name = slotNameFor({ recipe: recipe(), listPath, words: nameWords });
    // HA reads no ingredient inside a default: steps that use one cannot stay as it
    const uses = ingredientsUsedBy(recipe(), steps);
    const keepWhy =
      uses.length > 0
        ? t("blueprints.own.slot.keepNo", {
            names: uses.map((item) => quoted(item.name)).join(", "),
          })
        : null;

    flowView.value?.openMenu({
      title: t("blueprints.own.slot.askTitle", { name }),
      anchor,
      options: [
        {
          value: DEFAULT_CHOICE.empty,
          label: t("blueprints.own.slot.empty"),
          icon: "mdi-circle-off-outline",
          sub: t("blueprints.own.slot.emptySub"),
          isSubPlain: true,
          heading: t("blueprints.own.slot.askHeading"),
        },
        {
          value: DEFAULT_CHOICE.keep,
          label: t("blueprints.own.slot.keep"),
          icon: "mdi-history",
          sub: keepWhy ?? t("blueprints.own.slot.keepSub", { steps: titlesText(titles) }),
          isSubPlain: true,
          isDisabled: keepWhy !== null,
        },
      ],
      onPick: (choice) => {
        const keepSteps = choice === DEFAULT_CHOICE.keep;
        if (keepSteps && keepWhy) return;
        flowView.value?.close();
        const made = own.makeSlotAt(current, { listPath, from, count, name, keepSteps });
        if (!made) return;
        marked.value = made.key;
        const dropped =
          made.dropped.length > 0
            ? t("blueprints.own.droppedWithStep", {
                names: made.dropped.map((item) => quoted(item.name)).join(", "),
              })
            : "";
        toasts.show({
          text: [
            t("blueprints.own.slot.made", { name, group: t("blueprints.card.plug") }),
            keepSteps
              ? t("blueprints.own.slot.madeKeep", { steps: titlesText(titles) })
              : t("blueprints.own.slot.madeEmpty"),
            dropped,
          ]
            .filter(Boolean)
            .join(" "),
          tone: "info",
        });
        showBlock([...listPath, from].join("."));
      },
    });
  }

  /** "Wieder zu festen Schritten machen". */
  function makeFixed(block: DisplayBlock): void {
    const current = draft();
    if (!current || !block.slot) return;
    const name = recipe().ingredients.find((item) => item.key === block.slot)?.name ?? block.slot;
    flowView.value?.close();
    const { listPath, index } = block.position;
    const back = own.unmakeSlotAt(current, { listPath, index });
    if (!back) return;
    if (marked.value === back.key) marked.value = null;
    toasts.show({
      text:
        back.steps.length > 0
          ? t("blueprints.own.slot.backDone", { name, steps: stepsText(back.steps) })
          : t("blueprints.own.slot.backDoneEmpty", { name }),
      tone: "info",
    });
    if (back.steps.length > 0) showBlock([...listPath, index].join("."));
  }

  // ---- The type picker of a list ----

  /** "+ Aktion → Platz für eigene Schritte": an empty place at the end of the list. */
  function addPlace(target: AddTarget): void {
    const current = draft();
    if (!current) return;
    flowView.value?.close();
    // The marked flow counts a list that is a place as a whole as one step, like the view
    const list = valueAt(markedFlow(recipe()), target.listPath.join("."));
    const from = Array.isArray(list) ? list.length : 0;
    const name = slotNameFor({ recipe: recipe(), listPath: target.listPath, words: nameWords });
    const made = own.makeSlotAt(current, {
      listPath: target.listPath,
      from,
      count: 0,
      name,
      keepSteps: false,
    });
    if (!made) return;
    marked.value = made.key;
    toasts.show({
      text: t("blueprints.own.slot.added", { name, group: t("blueprints.card.plug") }),
      tone: "info",
    });
    showBlock([...target.listPath, from].join("."));
  }

  const extras = computed<BlockExtras | undefined>(() =>
    draft()
      ? {
          options: (block) => {
            const current = draft();
            if (!current) return [];
            return block.slot ? placeOptions(block, current) : stepOptions(block);
          },
          pick: ({ block, value, anchor }) => {
            if (value === SLOT_ACTION.back) makeFixed(block);
            else if (value === SLOT_ACTION.one || value === SLOT_ACTION.all) {
              askDefault({ block, isWhole: value === SLOT_ACTION.all, anchor });
            }
          },
          addOptions: (target) =>
            target.section === "action"
              ? [
                  {
                    value: SLOT_ACTION.add,
                    label: t("blueprints.own.slot.add"),
                    icon: "mdi-playlist-plus",
                    sub: t("blueprints.own.slot.addSub"),
                    isSubPlain: true,
                  },
                ]
              : [],
          addPick: ({ target, value }) => {
            if (value === SLOT_ACTION.add) addPlace(target);
          },
        }
      : undefined,
  );

  return { extras };
}
