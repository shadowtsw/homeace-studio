import type { SwitchAsKind } from "@/core/helpers/switchAs";

/** The kinds and the invert rule live once in core, the backend reads the same list. */
export {
  canInvert,
  INVERTIBLE_KINDS,
  isSwitchAsKind,
  SWITCH_AS_KINDS,
  type SwitchAsKind,
} from "@/core/helpers/switchAs";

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
