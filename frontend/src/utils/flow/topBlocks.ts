import type { DisplayBlock, DisplayFlow } from "@/types/editor";

/** The blocks of a flow's sections ("Wenn", "Und nur wenn", "Dann"), without those inside them. */
export const topBlocksOf = (flow: DisplayFlow | null): DisplayBlock[] =>
  flow ? [...flow.triggers, ...flow.conditions, ...flow.actions] : [];
