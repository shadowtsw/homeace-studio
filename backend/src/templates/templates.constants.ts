import { TEMPLATE_MAX_LENGTH } from "../core/sensors/templateCheck";

export const TEMPLATES_REPOSITORY = Symbol("TEMPLATES_REPOSITORY");

/**
 * The longest template "Ergebnis jetzt" sends to HA (core `TEMPLATE_MAX_LENGTH`, the same as a
 * template helper's "Zustand"). A limit keeps a pasted novel away from HA.
 */
export const MAX_TEMPLATE_LENGTH = TEMPLATE_MAX_LENGTH;

/** HA's own limit for one render, the one its developer tools use (`timeout: 3`). */
export const RENDER_TIMEOUT_S = 3;

/** "Beobachtet" names at most this many entities; HA may watch far more (`states | …`). */
export const MAX_WATCHED = 50;

/**
 * The longest result passed on, as text or as JSON. The page shows 300 characters; a template like
 * `{{ 'x' * 50000000 }}` would otherwise send megabytes on to the browser (review 0.17, R2-F1).
 */
export const MAX_RESULT_LENGTH = 2_000;

/** The longest error text passed on; HA's own are a line or two. */
export const MAX_ERROR_LENGTH = 500;

export const TEMPLATES_HA_COMMAND = {
  renderTemplate: "render_template",
} as const;
