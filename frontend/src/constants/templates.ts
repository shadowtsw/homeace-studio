import { TEMPLATE_MAX_LENGTH } from "@/core/sensors/templateCheck";

/** The longest formula "Ergebnis jetzt" sends (core; the backend checks it again). */
export const MAX_TEMPLATE_LENGTH = TEMPLATE_MAX_LENGTH;

/** Wait this long after the last key before HA computes the formula (like the YAML field). */
export const RENDER_DELAY_MS = 450;
