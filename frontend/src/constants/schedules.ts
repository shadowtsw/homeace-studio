/** What an edit in the week editor changes (dummy v82, owner 10.12.2026). */
export const SCHEDULE_EDIT_SCOPE = {
  /** The block on every day with the same time and extras ("Alle gewählten Tage"). */
  all: "all",
  /** Only the clicked block ("Nur Mo"). */
  one: "one",
} as const;

export type ScheduleEditScope = (typeof SCHEDULE_EDIT_SCOPE)[keyof typeof SCHEDULE_EDIT_SCOPE];

/** Rows grow with the window between these heights in the detail column (dummy v78). */
export const SCHEDULE_ROW_MIN_PX = 40;
export const SCHEDULE_ROW_MAX_PX = 72;
/** From this width of the editor the details stand beside the week, else below it. */
export const SCHEDULE_SIDE_PANEL_MIN_PX = 600;
/** A click on a free spot adds a block of this length. */
export const SCHEDULE_CLICK_BLOCK_SECONDS = 3600;
