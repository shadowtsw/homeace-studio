/**
 * The integration behind "Schalter als …" (HA's "Change device type of a switch"), one name for HA's
 * flow handler, config entry domain and registry platform.
 */
export const SWITCH_AS_INTEGRATION = "switch_as_x";

/** The kinds and the invert rule live once in core, the dialog reads the same list. */
export {
  canInvert,
  INVERTIBLE_KINDS,
  isSwitchAsKind,
  SWITCH_AS_KINDS,
  type SwitchAsKind,
} from "../../core/helpers/switchAs";
