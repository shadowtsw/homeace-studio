/** HA's read-only commands the dry run may use; nothing else is ever sent from here. */
export const DRYRUN_HA_COMMAND = {
  /** Like HA's "Test condition" in the editor: checks one condition with the real states. */
  testCondition: "test_condition",
  /** Renders one template with the real states (a subscription; the first event is the answer). */
  renderTemplate: "render_template",
} as const;

/** Questions handed to HA per round; the rest stay open with the engine's assumption. */
export const MAX_HA_QUESTIONS = 25;
/** Variables of the automation that are worked out before asking. */
export const MAX_VARIABLES = 50;
/** Seconds HA may spend on one template. */
export const RENDER_TIMEOUT_S = 3;
/** Names a variable may have; anything else (`__proto__` and other names starting with two underscores, dots, spaces) is skipped. */
export const VARIABLE_NAME = /^(?!__)[A-Za-z_][A-Za-z0-9_]*$/;
