export const PANE = {
  nav: "nav",
  list: "list",
} as const;

export type Pane = (typeof PANE)[keyof typeof PANE];

export const DEFAULT_PANE_WIDTHS: Record<Pane, number> = { nav: 268, list: 390 };

/** Min and max width per resizable pane, in pixels. */
export const PANE_WIDTH_LIMITS: Record<Pane, { min: number; max: number }> = {
  nav: { min: 200, max: 440 },
  list: { min: 300, max: 700 },
};

/** One arrow key press on a focused splitter moves it by this much. */
export const SPLITTER_KEYBOARD_STEP = 16;

/**
 * Wide screens (docs/ui/layout.md → Consistency, "Wide screens"): from this width of the content
 * (not of the window) a page of cards stands in two columns, every field of a form card takes one
 * of two columns, and a row stands in one flat line. CSS container queries cannot read a CSS
 * variable, so the number is written out in every `@container … (min-width: 1100px)`; a test checks
 * that each of them uses this value.
 */
export const WIDE_LAYOUT_FROM = 1100;
