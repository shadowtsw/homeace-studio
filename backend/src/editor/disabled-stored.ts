import { isRecord } from "../common/utils/record";
import type { HaEntityRegistryEntry } from "../ha/ha.types";
import type { FlowKind } from "./editor.model";
import type { EditorRepository } from "./repositories/editor.repository";

const BLUEPRINT_KEY = "use_blueprint";

export type DisabledRef = {
  kind: FlowKind;
  entityId: string;
  /** Its registry entry, when the caller has read the registry already (null: it has none). */
  entry?: Pick<HaEntityRegistryEntry, "disabled_by" | "unique_id"> | null;
};

type Config = Record<string, unknown>;

/**
 * The stored config of an automation or script disabled in HA (registry `disabled_by`, 0.17.3,
 * Fund 85 b). HA never sets such a flow up, so `automation/config` does not find it, while its
 * file still has it under the registry's unique ID. Null for any other flow (deleted, reloading).
 * Only the registry decides, never a state.
 */
export async function storedOfDisabled(
  editor: Pick<EditorRepository, "loadRegistryEntries" | "loadStoredConfig">,
  { kind, entityId, entry }: DisabledRef,
): Promise<Config | null> {
  const found =
    entry === undefined
      ? (await editor.loadRegistryEntries([entityId]).catch(() => null))?.[entityId]
      : entry;
  if (!found?.disabled_by || !found.unique_id) return null;
  return editor.loadStoredConfig({ kind, key: found.unique_id }).catch(() => null);
}

/**
 * What HA would run of a flow disabled in HA (0.17.3, Fund 109 and 111): the stored config, one
 * made from a blueprint filled with its values, the way HA hands out a flow it has set up (the
 * flow's own keys win, `use_blueprint` is gone). When HA cannot fill the blueprint (file gone, a
 * required value missing) it stays the stored one with `use_blueprint`, which is what HA hands out
 * for a flow that stands still. Null for any other flow.
 */
export async function shownOfDisabled(
  editor: Pick<EditorRepository, "loadRegistryEntries" | "loadStoredConfig" | "fillBlueprint">,
  ref: DisabledRef,
): Promise<Config | null> {
  const stored = await storedOfDisabled(editor, ref);
  if (stored === null) return null;
  return (await filledOf(editor, { kind: ref.kind, stored })) ?? stored;
}

/**
 * A stored config made from a blueprint, filled with its values the way HA hands out a flow it has
 * set up: the flow's own keys win, `use_blueprint` is gone. Null when it is not made from a
 * blueprint or HA cannot fill it (file gone, a required value missing).
 */
export async function filledOf(
  editor: Pick<EditorRepository, "fillBlueprint">,
  { kind, stored }: { kind: FlowKind; stored: Config },
): Promise<Config | null> {
  const use = stored[BLUEPRINT_KEY];
  if (!isRecord(use) || typeof use.path !== "string") return null;

  try {
    const input = isRecord(use.input) ? use.input : {};
    const filled = await editor.fillBlueprint({ kind, path: use.path, input });
    const own = Object.entries(stored).filter(([key]) => key !== BLUEPRINT_KEY);
    return { ...filled, ...Object.fromEntries(own) };
  } catch {
    return null;
  }
}

type DisabledEditor = Parameters<typeof shownOfDisabled>[0];

/** `loading`, or what `ofDisabled` reads when HA does not hand the flow out; else HA's error stays. */
async function orOfDisabled(
  loading: Promise<Config>,
  ofDisabled: () => Promise<Config | null>,
): Promise<Config> {
  try {
    return await loading;
  } catch (error) {
    const disabled = await ofDisabled();
    if (disabled === null) throw error;
    return disabled;
  }
}

/** HA's config of the flow (`loading`); for one disabled in HA its stored one. */
export const orStoredOfDisabled = (
  editor: DisabledEditor,
  ref: DisabledRef,
  loading: Promise<Config>,
): Promise<Config> => orOfDisabled(loading, () => storedOfDisabled(editor, ref));

/** HA's config of the flow (`loading`); for one disabled in HA what HA would run. */
export const orShownOfDisabled = (
  editor: DisabledEditor,
  ref: DisabledRef,
  loading: Promise<Config>,
): Promise<Config> => orOfDisabled(loading, () => shownOfDisabled(editor, ref));
