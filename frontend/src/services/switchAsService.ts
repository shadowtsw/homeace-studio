import type { SwitchAsKind } from "@/constants/switchAs";

import { apiPost } from "./api";

export type NewSwitchAs = {
  switchId: string;
  kind: SwitchAsKind;
  /** "Zustand umkehren"; only true for cover, lock and valve. */
  invert: boolean;
  /** The folder for the new helper (the switch's); null for none. */
  categoryPath: string | null;
};

/**
 * Shows a switch as a light, cover … in HA; HA hides the switch.
 *
 * @returns the new entity ID; null when HA was too slow to show it (the helper is there).
 */
export async function createSwitchAs(request: NewSwitchAs): Promise<string | null> {
  const result = await apiPost<{ entityId: string | null }>({
    path: "/helpers/switch-as",
    body: request,
  });

  return result.entityId;
}
