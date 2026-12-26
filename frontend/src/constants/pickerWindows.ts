/**
 * Sizes of the windows that pick a thing from a list (0.17.1, Fund 50): one place for the entity
 * window of the flow editor, the picker of a scene's devices and the picker of a group's members,
 * so they cannot drift apart. In px; a window shrinks to the viewport, its height stays fixed while
 * one clicks inside.
 */
export const ENTITY_WINDOW = { width: 480, height: 560 } as const;

/** The window for states (and the triggers "Ausgelöst durch"): a list of a few words, smaller. */
export const STATES_WINDOW = { width: 380, height: 460 } as const;

/** Extra height of a states window that has a line above its buttons (a word as state, a formula). */
export const STATES_NOTE_HEIGHT = 50;

/** The sheet on a phone has no width of its own, but the height stays fixed too (searching never moves it). */
export const SHEET_HEIGHT = { entity: 460, states: 380 } as const;
