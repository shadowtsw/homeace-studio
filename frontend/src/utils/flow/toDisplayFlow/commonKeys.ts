/** What every trigger and condition may have beside its own fields. */
export const COMMON_KEYS: ReadonlySet<string> = new Set([
  "trigger",
  "platform",
  "condition",
  "id",
  "alias",
  "enabled",
  "variables",
  "note",
  "target",
  "options",
  "metadata",
]);
