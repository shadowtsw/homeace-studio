import { computed, ref, shallowRef, type Ref } from "vue";

import {
  applyPlacement,
  blocksOfWeek,
  checkPlacement,
  dayOf,
  groupOf,
  nextBlockId,
  snapped,
  weekOfBlocks,
  type PlacementCheck,
  type ScheduleBlock,
} from "@/core/schedules/scheduleBlocks";
import { dataProblem, keptOf, type ScheduleKept } from "@/core/schedules/scheduleCheck";
import {
  SCHEDULE_DATA_TEXT_MAX_LENGTH,
  SCHEDULE_MAX_BLOCKS_PER_DAY,
  SCHEDULE_MAX_DATA_KEYS,
  SCHEDULE_SNAP_SECONDS,
  SECONDS_PER_DAY,
  SECONDS_PER_WEEK,
  WEEKDAYS,
  type HaScheduleWeek,
  type ScheduleData,
  type ScheduleValue,
} from "@/core/schedules/scheduleFormat";
import {
  SCHEDULE_CLICK_BLOCK_SECONDS,
  SCHEDULE_EDIT_SCOPE,
  type ScheduleEditScope,
} from "@/constants/schedules";

/**
 * The week editor of a schedule (dummy v82, owner 10.12.2026): blocks in seconds of the week, which
 * one is chosen, what an edit changes ("Alle gewählten Tage" or "Nur Mo"), dragging, typing and the
 * extras. Plain state without the DOM, so every rule is tested in useScheduleEditor.spec.ts; the
 * components (ScheduleEditor, AnchorTimeline) only draw it and pass gestures in.
 */

/** Why something did not happen; the components say it in the user's language. */
export type ScheduleEditorProblem = {
  code:
    | "order"
    | "tooLong"
    | "overlap"
    | "startAfterEnd"
    | "badTime"
    | "tooManyBlocks"
    | "noHour"
    | "dayNotFree"
    | "extraKey"
    | "extraReserved"
    | "extraTaken"
    | "extraNumber"
    | "extraText"
    | "tooManyExtras";
  /** The block an overlap hits. */
  hit?: ScheduleBlock;
  /** The extra concerned. */
  key?: string;
  /** The day concerned (0 = Monday). */
  day?: number;
  /** "start" / "end": the time field to mark. */
  field?: "start" | "end";
};

/** What a press on the time line means. */
export type ScheduleDragMode = "move" | "start" | "end" | "draw";

/** A point on the time line: row (0 = Monday) and seconds of that day, not snapped yet. */
export type SchedulePoint = { row: number; at: number; isPastEnd?: boolean };

export type ScheduleDrag = {
  mode: ScheduleDragMode;
  isMoved: boolean;
  /** Where the pointer is now. */
  row: number;
  /** The blocks as they would be after letting go (move, start, end), or new ones (draw). */
  preview: Map<string, ScheduleBlock>;
  ghosts: ScheduleBlock[];
  check: PlacementCheck;
};

export type ExtraKind = "text" | "number" | "bool";

type DragStart = {
  mode: ScheduleDragMode;
  /** The chosen block as it was at the press. */
  block: ScheduleBlock | null;
  /** Second of the week where the block was grabbed, minus its start. */
  grab: number;
  anchor: SchedulePoint;
};

const SNAP = SCHEDULE_SNAP_SECONDS;
const NUMBER_PATTERN = /^[+-]?(\d+([.,]\d*)?|[.,]\d+)$/;

/** The next point of the grid from `second` in the direction `step` (±1). */
function gridStep(second: number, step: number): number {
  return step > 0
    ? Math.floor(second / SNAP) * SNAP + SNAP
    : Math.ceil(second / SNAP) * SNAP - SNAP;
}

/** A number the user typed, with "," or "." as the decimal mark; null when it is none. */
export function parseNumber(text: string): number | null {
  const trimmed = text.trim();
  if (!NUMBER_PATTERN.test(trimmed)) return null;
  const value = Number(trimmed.replace(",", "."));

  return Number.isFinite(value) ? value : null;
}

export function useScheduleEditor({ scope }: { scope: Ref<ScheduleEditScope> }) {
  const blocks = ref<ScheduleBlock[]>([]);
  const selectedId = ref<string | null>(null);
  const problem = ref<ScheduleEditorProblem | null>(null);
  const drag = shallowRef<ScheduleDrag | null>(null);
  /** Extras HA has already: their names stay even when they break the rules. */
  let kept: ScheduleKept = keptOf(null);
  let dragStart: DragStart | null = null;

  const isOne = computed(() => scope.value === SCHEDULE_EDIT_SCOPE.one);
  const selected = computed(
    () => blocks.value.find((block) => block.id === selectedId.value) ?? null,
  );
  /** The same time with the same extras on other days (shown as one group). */
  const group = computed(() => (selected.value ? groupOf(blocks.value, selected.value) : []));
  /** What an edit changes: the group, or only the chosen block ("Nur …"). */
  const targets = computed(() => {
    if (!selected.value) return [];
    return isOne.value ? [selected.value] : group.value;
  });
  const week = computed(() => weekOfBlocks(blocks.value));

  /** Reads HA's week; the choice and any problem go. */
  function load(stored: Partial<HaScheduleWeek>): void {
    blocks.value = blocksOfWeek(stored);
    kept = keptOf(stored);
    selectedId.value = null;
    problem.value = null;
    drag.value = null;
    dragStart = null;
  }

  function select(id: string | null): void {
    if (id !== selectedId.value) problem.value = null;
    selectedId.value = id;
  }

  /** Too many blocks on one day once these are placed? */
  function isDayFull(next: readonly ScheduleBlock[]): boolean {
    const week = weekOfBlocks(next);
    return WEEKDAYS.some((day) => week[day].length > SCHEDULE_MAX_BLOCKS_PER_DAY);
  }

  /** Tries new places for blocks; a problem when they do not fit. */
  function place(moved: ScheduleBlock[], field?: "start" | "end"): boolean {
    const check = checkPlacement(blocks.value, moved);
    if (!check.isOk) {
      problem.value = {
        code: check.reason,
        ...(check.reason === "overlap" ? { hit: check.hit } : {}),
        ...(field ? { field } : {}),
      };
      return false;
    }
    const next = applyPlacement(blocks.value, moved);
    if (isDayFull(next)) {
      problem.value = { code: "tooManyBlocks" };
      return false;
    }
    blocks.value = next;
    problem.value = null;
    return true;
  }

  // --- Dragging -------------------------------------------------------------------------------

  /** A press on a block (with the edge grabbed) or on a free spot of a row. */
  function press({
    id,
    edge,
    point,
  }: {
    id: string | null;
    edge?: "start" | "end";
    point: SchedulePoint;
  }): void {
    const at = point.row * SECONDS_PER_DAY + snapped(point.at, SNAP);
    if (id) {
      select(id);
      const block = selected.value;
      if (!block) return;
      dragStart = {
        mode: edge ?? "move",
        block: { ...block },
        grab: at - block.start,
        anchor: point,
      };
    } else {
      dragStart = {
        mode: "draw",
        block: null,
        grab: 0,
        anchor: { ...point, at: snapped(point.at, SNAP) },
      };
    }
    drag.value = {
      mode: dragStart.mode,
      isMoved: false,
      row: point.row,
      preview: new Map(),
      ghosts: [],
      check: { isOk: true },
    };
  }

  /** The pointer moved while pressed. */
  function move(point: SchedulePoint): void {
    if (!dragStart || !drag.value) return;
    const at = Math.min(SECONDS_PER_DAY, Math.max(0, snapped(point.at, SNAP)));
    const pointer = point.row * SECONDS_PER_DAY + at;
    const preview = new Map<string, ScheduleBlock>();
    const ghosts: ScheduleBlock[] = [];
    let check: PlacementCheck;

    if (dragStart.mode === "draw") {
      const first = Math.min(dragStart.anchor.row, point.row);
      const last = Math.max(dragStart.anchor.row, point.row);
      let from = Math.min(dragStart.anchor.at, at);
      let to = Math.max(dragStart.anchor.at, at);
      if (to - from < SNAP) {
        to = Math.min(SECONDS_PER_DAY, from + SNAP);
        from = to - SNAP;
      }
      let id = nextBlockId(blocks.value);
      for (let row = first; row <= last; row++) {
        ghosts.push({
          id,
          start: row * SECONDS_PER_DAY + from,
          end: row * SECONDS_PER_DAY + to,
          data: {},
        });
        id = nextBlockId([...blocks.value, ...ghosts]);
      }
      check = checkPlacement(blocks.value, ghosts);
    } else {
      const block = dragStart.block as ScheduleBlock;
      let deltaStart = 0;
      let deltaEnd = 0;
      if (dragStart.mode === "move") {
        deltaStart = snapped(pointer - dragStart.grab, SNAP) - block.start;
        deltaEnd = deltaStart;
      } else if (dragStart.mode === "start") {
        deltaStart = Math.min(pointer, block.end - SNAP) - block.start;
      } else {
        // The end: in its own row up to 24:00; dragged into a later row it runs over midnight (into
        // an earlier row: past Sunday)
        const startDay = dayOf(block.start);
        const dayStart = Math.floor(block.start / SECONDS_PER_DAY) * SECONDS_PER_DAY;
        let end: number;
        if (point.row === startDay)
          end = point.isPastEnd ? dayStart + SECONDS_PER_DAY : dayStart + at;
        else {
          end = point.row * SECONDS_PER_DAY + at;
          if (end <= block.start) end += SECONDS_PER_WEEK;
        }
        end = Math.max(end, block.start + SNAP);
        deltaEnd = end - block.end;
      }
      for (const target of targets.value) {
        const original = target.id === block.id ? block : target;
        preview.set(target.id, {
          ...original,
          start: original.start + deltaStart,
          end: original.end + deltaEnd,
        });
      }
      check = checkPlacement(blocks.value, [...preview.values()]);
    }

    drag.value = { mode: dragStart.mode, isMoved: true, row: point.row, preview, ghosts, check };
  }

  /** Let go: the drag counts when it moved and fits; a click on a free spot adds an hour. */
  function release(): void {
    const current = drag.value;
    const start = dragStart;
    drag.value = null;
    dragStart = null;
    if (!current || !start) return;

    if (current.isMoved && current.check.isOk) {
      if (current.mode === "draw") {
        const first = current.ghosts[0];
        if (first && place(current.ghosts)) select(first.id);
      } else {
        place([...current.preview.values()]);
      }
      return;
    }
    if (current.isMoved && !current.check.isOk) return;
    if (start.mode === "draw") addHourAt(start.anchor);
  }

  /** Escape, a right click or the pointer lost: everything goes back. */
  function cancel(): void {
    drag.value = null;
    dragStart = null;
  }

  function addHourAt(point: SchedulePoint): void {
    const from = Math.min(point.at, SECONDS_PER_DAY - SCHEDULE_CLICK_BLOCK_SECONDS);
    const block: ScheduleBlock = {
      id: nextBlockId(blocks.value),
      start: point.row * SECONDS_PER_DAY + from,
      end: point.row * SECONDS_PER_DAY + from + SCHEDULE_CLICK_BLOCK_SECONDS,
      data: {},
    };
    if (place([block])) select(block.id);
    else {
      const why = problem.value;
      select(null);
      problem.value = { code: "noHour", ...(why?.hit ? { hit: why.hit } : {}) };
    }
  }

  // --- Keys, buttons and typing ---------------------------------------------------------------

  /** Arrow keys: 15 minutes (only the start, only the end) or a whole day. */
  function nudge({ edge, step }: { edge: "both" | "start" | "end"; step: number }): void {
    const block = selected.value;
    if (!block) return;
    const reference = edge === "end" ? block.end : block.start;
    const delta = gridStep(reference, step) - reference;
    place(
      targets.value.map((target) => ({
        ...target,
        start: edge === "end" ? target.start : target.start + delta,
        end: edge === "start" ? target.end : target.end + delta,
      })),
    );
  }

  function moveDays(step: number): void {
    const delta = step * SECONDS_PER_DAY;
    place(
      targets.value.map((target) => ({
        ...target,
        start: target.start + delta,
        end: target.end + delta,
      })),
    );
  }

  /**
   * Von or Bis typed (seconds of the day). Bis before Von runs over midnight into the next day.
   */
  function setTime(edge: "start" | "end", secondOfDay: number | null): void {
    const block = selected.value;
    if (!block) return;
    if (secondOfDay === null) {
      problem.value = { code: "badTime", field: edge };
      return;
    }
    const dayStart = Math.floor(block.start / SECONDS_PER_DAY) * SECONDS_PER_DAY;
    const moved = targets.value.map((target) => {
      const offset = Math.floor(target.start / SECONDS_PER_DAY) * SECONDS_PER_DAY - dayStart;
      if (edge === "start") return { ...target, start: dayStart + secondOfDay + offset };
      let end = dayStart + secondOfDay + offset;
      if (end <= target.start) end += SECONDS_PER_DAY;
      return { ...target, end };
    });
    if (edge === "start" && moved[0] && moved[0].start >= moved[0].end) {
      problem.value = { code: "startAfterEnd", field: edge };
      return;
    }
    place(moved, edge);
  }

  /** "−" / "+" beside Von and Bis: to the next quarter hour. */
  function stepTime(edge: "start" | "end", step: number): void {
    const block = selected.value;
    if (!block) return;
    const dayStart = Math.floor(block.start / SECONDS_PER_DAY) * SECONDS_PER_DAY;
    const current = (edge === "start" ? block.start : block.end) - dayStart;
    const next = gridStep(current, step);
    if (edge === "start")
      setTime("start", ((next % SECONDS_PER_DAY) + SECONDS_PER_DAY) % SECONDS_PER_DAY);
    else if (next > block.start - dayStart) {
      const moved = targets.value.map((target) => ({
        ...target,
        end: target.end + (next - current),
      }));
      place(moved, "end");
    }
  }

  /** Delete (the trash button, the Del key): the group or only the block. */
  function removeSelected(): void {
    const ids = new Set(targets.value.map((target) => target.id));
    blocks.value = blocks.value.filter((block) => !ids.has(block.id));
    select(null);
  }

  /** How a day's button behaves for the chosen block. */
  function dayState(day: number): "on" | "twin" | "free" | "blocked" {
    const block = selected.value;
    if (!block) return "free";
    if (targets.value.some((target) => dayOf(target.start) === day)) return "on";
    if (
      isOne.value &&
      group.value.some((other) => other.id !== block.id && dayOf(other.start) === day)
    ) {
      return "twin";
    }
    return checkPlacement(blocks.value, [copyTo(block, day)]).isOk ? "free" : "blocked";
  }

  function copyTo(block: ScheduleBlock, day: number): ScheduleBlock {
    const start = day * SECONDS_PER_DAY + (block.start % SECONDS_PER_DAY);
    return {
      ...block,
      id: nextBlockId(blocks.value),
      start,
      end: start + (block.end - block.start),
      data: { ...block.data },
    };
  }

  /**
   * A day's button: a day of the group out (not the last), a free day gets a copy; in "Nur …" a day
   * with the same time chooses that block.
   */
  function toggleDay(day: number): void {
    const block = selected.value;
    if (!block) return;
    const here = targets.value.find((target) => dayOf(target.start) === day);
    const twin =
      isOne.value &&
      !here &&
      group.value.find((other) => other.id !== block.id && dayOf(other.start) === day);
    if (twin) {
      select(twin.id);
      return;
    }
    if (here) {
      if (targets.value.length < 2) return;
      blocks.value = blocks.value.filter((other) => other.id !== here.id);
      if (here.id === selectedId.value) {
        selectedId.value = targets.value.find((target) => target.id !== here.id)?.id ?? null;
      }
      problem.value = null;
      return;
    }
    if (!place([copyTo(block, day)]))
      problem.value = { ...problem.value, code: "dayNotFree", day } as ScheduleEditorProblem;
  }

  // --- Extras ---------------------------------------------------------------------------------

  function setData(change: (data: ScheduleData) => ScheduleData): void {
    const ids = new Set(targets.value.map((target) => target.id));
    blocks.value = blocks.value.map((block) =>
      ids.has(block.id) ? { ...block, data: change(block.data) } : block,
    );
    problem.value = null;
  }

  /** A new extra with a free name (the first free of `names`, then `<fallback>_2` …). */
  function addExtra({ name, fallback }: { name: string; fallback: string }): string | null {
    const block = selected.value;
    if (!block) return null;
    if (Object.keys(block.data).length >= SCHEDULE_MAX_DATA_KEYS) {
      problem.value = { code: "tooManyExtras" };
      return null;
    }
    let key = name;
    for (let number = 2; Object.hasOwn(block.data, key); number++) key = `${fallback}_${number}`;
    setData((data) => ({ ...data, [key]: "" }));
    return key;
  }

  /** Renames an extra on the targets, keeping its place. */
  function renameExtra(old: string, typed: string): void {
    const block = selected.value;
    if (!block) return;
    const key = typed.trim();
    // Back to the name it has: a refusal of a name typed before is gone
    if (key === old) {
      problem.value = null;
      return;
    }
    const code = dataProblem({ key, value: "", kept });
    if (code) {
      problem.value = { code: code === "dataKeyReserved" ? "extraReserved" : "extraKey", key };
      return;
    }
    if (Object.hasOwn(block.data, key)) {
      problem.value = { code: "extraTaken", key };
      return;
    }
    setData((data) =>
      Object.fromEntries(
        Object.entries(data).map(([name, value]) => [name === old ? key : name, value]),
      ),
    );
  }

  function setExtraValue(key: string, raw: string): void {
    const block = selected.value;
    if (!block || !Object.hasOwn(block.data, key)) return;
    const current = block.data[key];
    let value: ScheduleValue = raw;
    if (typeof current === "number") {
      const number = parseNumber(raw);
      if (number === null) {
        problem.value = { code: "extraNumber", key };
        return;
      }
      value = number;
    } else if (raw.length > SCHEDULE_DATA_TEXT_MAX_LENGTH) {
      problem.value = { code: "extraText", key };
      return;
    }
    setData((data) => ({ ...data, [key]: value }));
  }

  function setExtraBool(key: string, value: boolean): void {
    setData((data) => ({ ...data, [key]: value }));
  }

  /** Text, number or yes/no; the value is carried over where it makes sense. */
  function setExtraKind(key: string, kind: ExtraKind, words: { yes: string; no: string }): void {
    const block = selected.value;
    if (!block || !Object.hasOwn(block.data, key)) return;
    const value = block.data[key];
    let next: ScheduleValue;
    if (kind === "bool") next = value === true || value === 1 || value === words.yes;
    else if (kind === "number")
      next = typeof value === "string" ? (parseNumber(value) ?? 0) : Number(value);
    else if (typeof value === "boolean") next = value ? words.yes : words.no;
    else next = String(value);
    setData((data) => ({ ...data, [key]: next }));
  }

  function removeExtra(key: string): void {
    setData((data) => Object.fromEntries(Object.entries(data).filter(([name]) => name !== key)));
  }

  return {
    blocks,
    selectedId,
    selected,
    group,
    targets,
    problem,
    drag,
    week,
    load,
    select,
    press,
    move,
    release,
    cancel,
    nudge,
    moveDays,
    setTime,
    stepTime,
    removeSelected,
    dayState,
    toggleDay,
    addExtra,
    renameExtra,
    setExtraValue,
    setExtraBool,
    setExtraKind,
    removeExtra,
  };
}

export type ScheduleEditor = ReturnType<typeof useScheduleEditor>;
