import { computed, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { excludedNameList, targetRestOf } from "@/utils/blueprints/targetValue";
import { isMatchWord } from "@/utils/flow/entityMatch";

import { useFillNames } from "./useFillNames";

/**
 * The line over the rows of a target that names what it holds without a row in the list (0.17.3,
 * Fund 59): floors, labels, what it leaves out, and things the home does not know. They stay in the
 * value, nothing removes them quietly: "Steht auch im Ziel, hier ohne eigene Zeile: Etage
 * „Erdgeschoss“, Label „Nacht“. …". HA's words `all` and `none` have no row either; they are named
 * as the picker names them, with what a row does to them (Fund 102, Fund 64): "Im Ziel: „Alle
 * Entitäten“ (steht nur allein, eine andere Auswahl ersetzt es)." Null when there is nothing of
 * that kind.
 */
export function useTargetRest({
  ingredient,
  value,
}: {
  ingredient: Readonly<Ref<Ingredient | null>>;
  value: Readonly<Ref<unknown>>;
}) {
  const { t } = useI18n();
  const fillStore = useBlueprintFillStore();
  const lookups = useLookupsStore();
  const flowTexts = useFlowTexts();
  const names = useFillNames();

  return computed((): string | null => {
    if (ingredient.value?.selector.kind !== "target") return null;
    const rest = targetRestOf({ value: value.value, home: fillStore.home });
    if (!rest) return null;
    const labels = flowTexts.value.labels;
    const quoted = (text: string): string => t("common.quoted", { text });
    const named = (word: string | undefined, text: string): string =>
      [word, quoted(text)].filter(Boolean).join(" ");
    const floorName = (id: string): string =>
      lookups.floors.find((floor) => floor.floorId === id)?.name ?? id;
    const labelName = (id: string): string =>
      lookups.labels.find((label) => label.labelId === id)?.name ?? id;
    const keyWord = { entity_id: undefined, device_id: labels.device, area_id: labels.area };
    const targetNames = {
      floors: Object.fromEntries(lookups.floors.map((floor) => [floor.floorId, floor.name])),
      labels: Object.fromEntries(lookups.labels.map((label) => [label.labelId, label.name])),
    };
    const left = excludedNameList({ value: value.value, names: names.value, targetNames });
    const isWord = ({ key, id }: { key: string; id: string }): boolean =>
      key === "entity_id" && isMatchWord(id);
    const words = rest.unknown.filter(isWord).map(({ id }) =>
      t("blueprints.fill.list.targetWord", {
        word: quoted(t(`picker.matchWords.${id.toLowerCase()}`)),
        alone: t("picker.alone"),
      }),
    );
    const parts = [
      ...rest.floors.map((id) => named(labels.floor, floorName(id))),
      ...rest.labels.map((id) => named(labels.label, labelName(id))),
      ...left.map((name) => named(labels.exclude, name)),
      ...rest.unknown.filter((item) => !isWord(item)).map(({ key, id }) => named(keyWord[key], id)),
    ];
    const others = parts.length
      ? t("blueprints.fill.list.targetRest", { names: parts.join(", ") })
      : "";
    return [...words, others].filter(Boolean).join(" ");
  });
}
