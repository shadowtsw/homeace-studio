import type { FlowKind } from "./editor.model";
import type { EditorRepository } from "./repositories/editor.repository";

/**
 * The stored config of an automation or script disabled in HA (registry `disabled_by`, 0.17.3,
 * Fund 85 b). HA never sets such a flow up, so `automation/config` does not find it, while its
 * file still has it under the registry's unique ID. Null for any other flow (deleted, reloading).
 */
export async function storedOfDisabled(
  editor: Pick<EditorRepository, "loadRegistryEntries" | "loadStoredConfig">,
  { kind, entityId }: { kind: FlowKind; entityId: string },
): Promise<Record<string, unknown> | null> {
  const entry = (await editor.loadRegistryEntries([entityId]).catch(() => null))?.[entityId];
  if (!entry?.disabled_by || !entry.unique_id) return null;
  return editor.loadStoredConfig({ kind, key: entry.unique_id }).catch(() => null);
}
