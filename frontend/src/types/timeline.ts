/**
 * The time line with anchors (new pattern, 0.17.0, dummy v77–v82): rows (days) with time running
 * across, items with an anchor at each end, dragged by the pointer. The schedule helper's week
 * editor uses it; the planner (Zeitplaner) will use it for its day plans.
 */

export type TimelineRow = {
  key: string;
  /** Short name at the row's start ("Mo"). */
  label: string;
  /** Long name as its tooltip ("Montag"). */
  title: string;
  /** Today's row: its name in the accent. */
  isCurrent?: boolean;
};

/** The part of an item in one row, in seconds of that row. */
export type TimelinePiece = {
  row: number;
  from: number;
  to: number;
  /** Carries the start anchor and the label. */
  isFirst: boolean;
  /** Carries the end anchor. */
  isLast: boolean;
};

export type TimelineItem = {
  id: string;
  pieces: TimelinePiece[];
  /** What the item may say, longest first; the first that fits its width is shown. */
  labels: string[];
  /** CSS variables of its colour: `--tone` and `--tone-soft`. */
  tone: Record<string, string>;
  /**
   * chosen: the one being edited (accent fill, anchors); group: changes along (accent frame, tint);
   * twin: same time elsewhere, only a hint (dashed frame).
   */
  look: "" | "chosen" | "group" | "twin";
  /** Part of a drag that cannot be let go here. */
  isRefused?: boolean;
  /** Tooltip and what a screen reader says. */
  title: string;
};

/** Where the pointer is on the line, in seconds of the row (not snapped). */
export type TimelinePoint = { row: number; at: number; isPastEnd: boolean };

/** Rows lit while dragging: the fitting ones dashed, the one under the pointer solid. */
export type TimelineDropLook = { rows: ReadonlySet<number>; under: number | null; isOk: boolean };

/** The sign at the pointer while dragging: "Loslassen: …", or in grey why not. */
export type TimelineSign = { text: string; isOk: boolean };
