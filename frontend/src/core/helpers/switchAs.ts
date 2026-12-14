// Copied from core/helpers/switchAs.ts by scripts/sync-core.mjs. Edit it there and run the script.
// "Schalter als Leuchte, Abdeckung …" (HA's `switch_as_x`, "Change device type of a switch"): the
// kinds a switch can show up as. The dialog and the backend read the same list (0.17).

/** What a switch can be shown as, in the order of the dialog's tiles (HA's `TARGET_DOMAIN_OPTIONS`). */
export const SWITCH_AS_KINDS = ["light", "cover", "fan", "lock", "siren", "valve"] as const;

export type SwitchAsKind = (typeof SWITCH_AS_KINDS)[number];

/** HA uses "Zustand umkehren" (`invert`) only for these; its form offers the field for every kind. */
export const INVERTIBLE_KINDS: readonly SwitchAsKind[] = ["cover", "lock", "valve"];

/** Whether a value is one of the kinds a switch can show up as. */

export const isSwitchAsKind = (value: unknown): value is SwitchAsKind =>
  (SWITCH_AS_KINDS as readonly unknown[]).includes(value);

/** Whether HA's "Zustand umkehren" applies to this kind. */

export const canInvert = (kind: SwitchAsKind): boolean => INVERTIBLE_KINDS.includes(kind);
