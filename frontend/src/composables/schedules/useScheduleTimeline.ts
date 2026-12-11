import { computed, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import type {
  TimelineDropLook,
  TimelineItem,
  TimelineRow,
  TimelineSign,
} from "@/components/common/timeline/timelineTypes";
import type { useScheduleEditor } from "@/composables/schedules/useScheduleEditor";
import type { ScheduleEditScope } from "@/constants/schedules";
import {
  dataSignature,
  dayOf,
  hasData,
  piecesOf,
  type ScheduleBlock,
} from "@/core/schedules/scheduleBlocks";
import {
  SCHEDULE_MAX_BLOCKS_PER_DAY,
  SCHEDULE_MAX_DATA_KEYS,
  WEEKDAYS,
} from "@/core/schedules/scheduleFormat";
import {
  dataText,
  dayLong,
  dayShort,
  problemText,
  rangeText,
  startText,
  timesText,
  valueText,
} from "@/utils/schedules/scheduleText";

/** The tones of blocks with extras, one per set of values (no extras: the accent). */
const TONES = ["flow-if", "flow-when", "kind-script", "kind-scene"];

const MAX = { blocks: SCHEDULE_MAX_BLOCKS_PER_DAY, extras: SCHEDULE_MAX_DATA_KEYS };

type UseScheduleTimelineOptions = {
  editor: ReturnType<typeof useScheduleEditor>;
  /** The row of today, marked on the time line. */
  nowRow: Ref<number>;
  /** "Nur dieser Block" or the whole group: decides which blocks show as twins. */
  scope: Ref<ScheduleEditScope>;
};

/**
 * What the time line of the week editor draws (dummy v82): one row per day, the blocks with their
 * tones and labels (as they would be after letting go, while dragging), the legend of the extras,
 * and while dragging the rows that light up and the sign that says what letting go does.
 */
export function useScheduleTimeline({ editor, nowRow, scope }: UseScheduleTimelineOptions) {
  const { t, locale } = useI18n();

  const rows = computed((): TimelineRow[] =>
    WEEKDAYS.map((day, index) => ({
      key: day,
      label: dayShort(t, index),
      title: dayLong(t, index),
      isCurrent: index === nowRow.value,
    })),
  );

  /** The blocks as they would be after letting go, while dragging. */
  const shown = computed((): ScheduleBlock[] => {
    const drag = editor.drag.value;
    if (!drag?.isMoved) return editor.blocks.value;

    return [
      ...editor.blocks.value.map((block) => drag.preview.get(block.id) ?? block),
      ...drag.ghosts,
    ];
  });

  const movingIds = computed(() => {
    const drag = editor.drag.value;
    if (!drag?.isMoved) return new Set<string>();
    return new Set([...drag.preview.keys(), ...drag.ghosts.map((ghost) => ghost.id)]);
  });

  /** Sets of extras in the order they first appear; each gets the next tone. */
  const signatures = computed(() => {
    const seen: string[] = [];
    for (const block of editor.blocks.value) {
      const signature = dataSignature(block.data);
      if (hasData(block) && !seen.includes(signature)) seen.push(signature);
    }
    return seen;
  });

  function toneOf(block: Pick<ScheduleBlock, "data">): Record<string, string> {
    const index = signatures.value.indexOf(dataSignature(block.data));
    if (!hasData(block) || index < 0) {
      return { "--tone": "var(--accent)", "--tone-soft": "var(--accent-soft)" };
    }
    const name = TONES[index % TONES.length];
    return { "--tone": `var(--${name})`, "--tone-soft": `var(--${name}-soft)` };
  }

  const items = computed((): TimelineItem[] => {
    const groupIds = new Set(editor.targets.value.map((block) => block.id));
    const isOne = scope.value === "one";
    const twinIds = isOne
      ? new Set(editor.group.value.map((block) => block.id))
      : new Set<string>();
    const isRefused = editor.drag.value?.isMoved === true && !editor.drag.value.check.isOk;

    return shown.value.map((block) => {
      const times = timesText(block);
      const values = Object.values(block.data);
      const first =
        values.length > 0 ? valueText({ t, locale: locale.value, value: values[0] }) : "";
      const extras = hasData(block)
        ? ` · ${dataText({ t, locale: locale.value, data: block.data })}`
        : "";
      let look: TimelineItem["look"] = "";
      if (block.id === editor.selectedId.value) look = "chosen";
      else if (groupIds.has(block.id)) look = "group";
      else if (twinIds.has(block.id)) look = "twin";

      return {
        id: block.id,
        pieces: piecesOf(block).map((piece) => ({ ...piece, row: piece.day })),
        labels: [...(first ? [`${times} · ${first}`] : []), times, startText(block)],
        tone: toneOf(block),
        look,
        isRefused: isRefused && movingIds.value.has(block.id),
        title: `${rangeText(t, block)}${extras}`,
      };
    });
  });

  const legend = computed(() =>
    signatures.value.map((signature) => {
      const block = editor.blocks.value.find((item) => dataSignature(item.data) === signature);
      const data = block?.data ?? {};
      return {
        key: signature,
        tone: toneOf({ data }),
        text: dataText({ t, locale: locale.value, data }),
      };
    }),
  );

  // --- Dragging: the rows light up, the sign says what letting go does ------------------------------

  const drop = computed((): TimelineDropLook | null => {
    const drag = editor.drag.value;
    if (!drag?.isMoved) return null;
    const fit = new Set(
      shown.value
        .filter((block) => movingIds.value.has(block.id))
        .flatMap((block) => piecesOf(block).map((piece) => piece.day)),
    );
    return { rows: fit, under: drag.row, isOk: drag.check.isOk };
  });

  const sign = computed((): TimelineSign | null => {
    const drag = editor.drag.value;
    if (!drag?.isMoved) return null;
    if (!drag.check.isOk) {
      const why = problemText({
        t,
        problem: {
          code: drag.check.reason,
          ...(drag.check.reason === "overlap" ? { hit: drag.check.hit } : {}),
        },
        max: MAX,
      });
      return { text: t("schedule.drag.no", { why }), isOk: false };
    }
    if (drag.mode === "draw") {
      const first = drag.ghosts[0];
      const last = drag.ghosts[drag.ghosts.length - 1];
      if (!first || !last) return null;
      const days =
        drag.ghosts.length > 1
          ? `${dayShort(t, dayOf(first.start))}–${dayShort(t, dayOf(last.start))}`
          : dayShort(t, dayOf(first.start));
      return { text: t("schedule.drag.new", { days, times: timesText(first) }), isOk: true };
    }
    const moved = [...drag.preview.values()];
    const chosen = drag.preview.get(editor.selectedId.value ?? "") ?? moved[0];
    if (!chosen) return null;
    return {
      text: t(
        "schedule.drag.place",
        { range: rangeText(t, chosen), count: moved.length },
        moved.length,
      ),
      isOk: true,
    };
  });

  return { rows, items, legend, drop, sign };
}
