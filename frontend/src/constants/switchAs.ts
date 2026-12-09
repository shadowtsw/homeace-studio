/**
 * "Schalter als Leuchte, Abdeckung …" (HA's `switch_as_x`): the kinds a switch can show up as, in
 * the order of the dialog's tiles; the same list as the backend's.
 */
export const SWITCH_AS_KINDS = ["light", "cover", "fan", "lock", "siren", "valve"] as const;

export type SwitchAsKind = (typeof SWITCH_AS_KINDS)[number];

/** HA uses "Zustand umkehren" only for these. */
export const INVERTIBLE_KINDS: readonly SwitchAsKind[] = ["cover", "lock", "valve"];

export const SWITCH_AS_ICON: Record<SwitchAsKind, string> = {
  light: "mdi-lightbulb-outline",
  cover: "mdi-window-shutter",
  fan: "mdi-fan",
  lock: "mdi-lock-outline",
  siren: "mdi-bullhorn-outline",
  valve: "mdi-valve",
};

/** Only switches can be shown as something else. */
export const SWITCH_DOMAIN = "switch";

export const isSwitchAsKind = (value: string): value is SwitchAsKind =>
  (SWITCH_AS_KINDS as readonly string[]).includes(value);

export const canInvert = (kind: SwitchAsKind): boolean => INVERTIBLE_KINDS.includes(kind);
