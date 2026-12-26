import { useI18n } from "vue-i18n";

import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import { useLookupsStore } from "@/stores/lookupsStore";
import { thingText } from "@/utils/blueprints/fillValues";

import { useFillNames } from "./useFillNames";

/**
 * The things of a value in words, the same in every tile, place and row of the filling: "Licht Flur,
 * Küche + 2". A target names its floors and labels like the flow does, and what it leaves out
 * ("ohne …"), so nothing in it goes unseen. `isFull`: every name, for the hint on hovering.
 */
export function useThingText(): (value: unknown, isFull?: boolean) => string {
  const { t } = useI18n();
  const lookups = useLookupsStore();
  const flowTexts = useFlowTexts();
  const names = useFillNames();

  return (value, isFull = false) =>
    thingText({
      value,
      isFull,
      names: names.value,
      targetNames: {
        floors: Object.fromEntries(lookups.floors.map((floor) => [floor.floorId, floor.name])),
        labels: Object.fromEntries(lookups.labels.map((label) => [label.labelId, label.name])),
      },
      matchWords: flowTexts.value.matchWords,
      more: (count) => t("blueprints.fill.more", { count }),
      except: (left) => `${flowTexts.value.labels.exclude ?? ""} ${left}`,
    });
}
