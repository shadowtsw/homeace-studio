/** What a flow does with an entity, in display order. */
export type DependencyRole = "trigger" | "condition" | "action" | "member" | "value" | "call";

export const DEPENDENCY_ROLES: readonly DependencyRole[] = [
  "trigger",
  "condition",
  "action",
  "member",
  "value",
  "call",
];
