/**
 * The longest formula "Ergebnis jetzt" sends (mirrors `MAX_TEMPLATE_LENGTH` in
 * `backend/src/templates/templates.constants.ts`; the backend checks it again).
 */
export const MAX_TEMPLATE_LENGTH = 10_000;

/** Wait this long after the last key before HA computes the formula (like the YAML field). */
export const RENDER_DELAY_MS = 450;
