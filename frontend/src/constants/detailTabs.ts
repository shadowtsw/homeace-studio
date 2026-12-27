/** At most this many entries are open at once in the detail column (owner, 21.12.). */
export const MAX_OPEN_TABS = 5;

/** Up to this width (phones) the detail is a layer of its own and has no open tabs. */
export const NO_OPEN_TABS_MEDIA_QUERY = "(max-width: 820px)";

/** The details below the open tabs, for screen readers. */
export const OPEN_TAB_PANEL_ID = "open-tab-panel";

export const openTabId = (key: number): string => `open-tab-${key}`;
