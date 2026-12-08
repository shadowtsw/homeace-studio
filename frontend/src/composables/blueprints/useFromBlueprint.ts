import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { QuickMenuItem } from "@/components/common/QuickMenu.vue";
import type { BlueprintListRow } from "@/services/blueprintsService";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useContextMenuStore, type ContextMenuModel } from "@/stores/contextMenuStore";
import {
  blueprintIconOf,
  blueprintKey,
  groupRows,
  isUnusable,
} from "@/utils/blueprints/blueprintList";

import { useFillFrom } from "./useFillFrom";

/** Key of the menu that "+ Neu → Aus Blueprint …" opens at the "Neu" button. */
export const FROM_BLUEPRINT_MENU_KEY = "new:fromBlueprint";

/** Where the filling starts: a folder (its path and name), or none like "Verwenden". */
export type FromBlueprintPlace = { categoryPath: string | null; name?: string };

/** How a button opened the menu, as "⋮" opens the context menu. */
export type MenuOpening = { anchor: HTMLElement; isKeyboard: boolean; isTouch: boolean };

type FromBlueprintOptions = {
  /** The detail column shows the filling (on phones the detail layer comes up). */
  showDetail: () => void;
  /** The filling did not start: the Blueprints page shows the blueprint and says why. */
  showBlueprint: () => void;
};

/**
 * "Aus Blueprint …" in "+ Neu" of the list and in a folder's context menu (0.17, owner 08.12.:
 * „warum nicht im +Neu des Ordners, Kontext wäre auch ok“): the next step of the same menu lists
 * the blueprints like the Blueprints page (groups, unusable ones grey with why); a pick fills it in
 * with that folder in the card "Ort". Nothing reaches HA before "In HA anlegen".
 */
export function useFromBlueprint({ showDetail, showBlueprint }: FromBlueprintOptions) {
  const { t, locale } = useI18n();
  const blueprints = useBlueprintsStore();
  const fillStore = useBlueprintFillStore();
  const contextMenu = useContextMenuStore();
  const { fillFrom } = useFillFrom();

  /** A filling is open already: one at a time. */
  const isBusy = computed(() => fillStore.fill !== null);

  /** What it makes, or why HA cannot load it (as on the Blueprints page). */
  function subOf(row: BlueprintListRow): string {
    if (row.isMissing) return t("blueprints.list.missing");
    if (row.error !== null) return t("blueprints.list.broken");
    return t(`blueprints.kind.${row.domain}`);
  }

  function itemsOf(): QuickMenuItem[] {
    if (!blueprints.hasLoaded) {
      const text = blueprints.loadError ? t("errors.loadFailed") : t("blueprints.list.loading");
      return [{ id: "note", label: text, icon: "mdi-information-outline", isNote: true }];
    }
    const groups = groupRows({ rows: blueprints.rows, locale: locale.value });
    if (groups.length === 0)
      return [
        {
          id: "note",
          label: t("blueprints.list.none"),
          icon: "mdi-information-outline",
          isNote: true,
        },
      ];
    return groups.flatMap(({ group, rows }) =>
      rows.map((row, index) => ({
        id: blueprintKey(row),
        label: row.name,
        sub: subOf(row),
        icon: blueprintIconOf(row),
        heading: index === 0 ? t(`blueprints.list.groups.${group}`) : undefined,
        isDisabled: isUnusable(row),
      })),
    );
  }

  /** The step that lists the blueprints for `place`. */
  function stepOf(place: FromBlueprintPlace): ContextMenuModel {
    return {
      title: place.name
        ? t("blueprints.from.title", { name: place.name })
        : t("blueprints.from.titleLoose"),
      items: itemsOf(),
      onPick: (key) => {
        contextMenu.close();
        void start({ key, categoryPath: place.categoryPath });
      },
    };
  }

  /** The list loads with the page; a pick right at the start waits for it. */
  async function ready(): Promise<void> {
    if (!blueprints.hasLoaded) await blueprints.load();
  }

  /** In a folder's context menu: the next step of the same menu, in the same place. */
  async function showStep(place: FromBlueprintPlace): Promise<void> {
    await ready();
    contextMenu.replace(stepOf(place));
  }

  /** "+ Neu → Aus Blueprint …": the same step as a menu at the "Neu" button, like "⋮". */
  async function openAt({
    anchor,
    place,
    isKeyboard,
    isTouch,
  }: MenuOpening & { place: FromBlueprintPlace }): Promise<void> {
    await ready();
    if (!anchor.isConnected) return;
    contextMenu.show({
      ...stepOf(place),
      key: FROM_BLUEPRINT_MENU_KEY,
      anchor,
      point: null,
      isKeyboard,
      isTouch,
    });
  }

  async function start({
    key,
    categoryPath,
  }: {
    key: string;
    categoryPath: string | null;
  }): Promise<void> {
    if (isBusy.value) return;
    const isStarted = await fillFrom({ key, categoryPath });
    if (isStarted) showDetail();
    else if (!fillStore.fill) showBlueprint();
  }

  return { isBusy, showStep, openAt };
}
