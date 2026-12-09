export const TEMPLATES_REPOSITORY = Symbol("TEMPLATES_REPOSITORY");

/**
 * The longest template "Ergebnis jetzt" sends to HA. Real ones are a few lines; the biggest template
 * helper on the owner's HA has about 1,500 characters. A limit keeps a pasted novel away from HA.
 */
export const MAX_TEMPLATE_LENGTH = 10_000;

/** HA's own limit for one render, the one its developer tools use (`timeout: 3`). */
export const RENDER_TIMEOUT_S = 3;

/** "Beobachtet" names at most this many entities; HA may watch far more (`states | …`). */
export const MAX_WATCHED = 50;

/** The longest error text passed on; HA's own are a line or two. */
export const MAX_ERROR_LENGTH = 500;

export const TEMPLATES_HA_COMMAND = {
  renderTemplate: "render_template",
} as const;
