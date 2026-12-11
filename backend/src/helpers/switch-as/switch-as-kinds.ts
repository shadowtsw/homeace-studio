/**
 * The integration behind "Schalter als …" (HA's "Change device type of a switch"), one name for HA's
 * flow handler, config entry domain and registry platform.
 */
export const SWITCH_AS_INTEGRATION = "switch_as_x";

/** What a switch can be shown as, in the order of the dialog's tiles (HA's `TARGET_DOMAIN_OPTIONS`). */
export const SWITCH_AS_KINDS = ["light", "cover", "fan", "lock", "siren", "valve"] as const;

export type SwitchAsKind = (typeof SWITCH_AS_KINDS)[number];

/** HA uses "Umkehren" (`invert`) only for these; its form offers the field for every kind. */
export const INVERTIBLE_KINDS: readonly SwitchAsKind[] = ["cover", "lock", "valve"];

export const isSwitchAsKind = (value: unknown): value is SwitchAsKind =>
  (SWITCH_AS_KINDS as readonly unknown[]).includes(value);

export const canInvert = (kind: SwitchAsKind): boolean => INVERTIBLE_KINDS.includes(kind);
