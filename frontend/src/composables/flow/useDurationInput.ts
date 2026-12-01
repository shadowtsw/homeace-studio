import { computed, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";

import type { ChipEdit, DurationKind } from "@/types/editor";
import type { SegmentedOption } from "@/types/segmented";
import { joinDuration, splitDuration } from "@/utils/flow/duration";
import { startValueOf } from "@/utils/flow/editValue";

/** Where a duration points; plus and minus count as after and before. */
export type DurationDirection = "none" | "before" | "after";

const DURATION_PARTS = ["hours", "minutes", "seconds"] as const;
const PARTS_WITH_DAYS = ["days", ...DURATION_PARTS] as const;

const PLUS = "+";
const MINUS = "−";

/** The duration in the chip editor: its parts, and whether it is before, after or none at all. */
export function useDurationInput({ edit }: { edit: ChipEdit }) {
  const { t } = useI18n();
  const { editor } = edit;
  const kind: DurationKind = editor.type === "duration" ? editor : {};
  const isOffset = kind.sign === "offset";

  // The duration now, in the fields the editor has
  const start = splitDuration({ value: startValueOf(edit), hasDays: kind.hasDays });
  const duration = reactive({
    days: start?.days ?? 0,
    hours: start?.hours ?? 0,
    minutes: start?.minutes ?? 0,
    seconds: start?.seconds ?? 0,
  });
  const durationParts = kind.hasDays ? PARTS_WITH_DAYS : DURATION_PARTS;
  const isZero = PARTS_WITH_DAYS.every((part) => duration[part] === 0);

  const direction = ref<DurationDirection>(startDirection());
  /** "Kein Versatz": the fields stay where they are, but count for nothing. */
  const isDurationOff = computed(() => direction.value === "none");
  const directions = computed((): SegmentedOption<DurationDirection>[] => {
    if (kind.sign === undefined) return [];
    if (!isOffset) {
      return [
        { value: "after", label: PLUS },
        { value: "before", label: MINUS },
      ];
    }

    return [
      { value: "none", label: t("flow.offset.none") },
      { value: "before", label: t("flow.offset.before") },
      { value: "after", label: t("flow.offset.after") },
    ];
  });

  /** An offset that is only being added starts with "Vorher"; that is what most are for. */
  function startDirection(): DurationDirection {
    const isNew = edit.value === undefined && edit.fallback === undefined;

    if (start?.isNegative) return "before";
    if (!isOffset || !isZero) return "after";

    return isNew ? "before" : "none";
  }

  /** What the fields hold, to tell whether the user changed anything; an emptied field is zero. */
  function durationState(): unknown[] {
    return [direction.value, ...PARTS_WITH_DAYS.map((part) => duration[part] || 0)];
  }

  function durationValue(): unknown {
    const amount = (part: (typeof PARTS_WITH_DAYS)[number]): number =>
      isDurationOff.value ? 0 : duration[part] || 0;

    return joinDuration({
      days: amount("days"),
      hours: amount("hours"),
      minutes: amount("minutes"),
      seconds: amount("seconds"),
      isNegative: direction.value === "before",
      hasDays: kind.hasDays,
      original: edit.value,
    });
  }

  return {
    duration,
    durationParts,
    direction,
    directions,
    isDurationOff,
    durationState,
    durationValue,
  };
}
