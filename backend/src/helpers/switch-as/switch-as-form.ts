import type { HaEntityRegistryEntry } from "../../ha/ha.types";
import { isRecord } from "../../common/utils/record";
import { readFlowForm, type FlowFormField } from "../config-flow/flow-form";
import {
  canInvert,
  isSwitchAsKind,
  SWITCH_AS_INTEGRATION,
  SWITCH_AS_KINDS,
  type SwitchAsKind,
} from "./switch-as-kinds";

/** HA's only step of the dialog (2025.8 to 2026.12 alike). */
export const SWITCH_AS_STEP = "user";
const FIELD = { switch: "entity_id", kind: "target_domain", invert: "invert" } as const;
/** A switch's entity ID: only the domain `switch`, the way HA writes IDs. */
export const SWITCH_ID_PATTERN = /^switch\.[a-z0-9_]{1,255}$/;

/** Why a request cannot go to HA's dialog. */
export class SwitchAsFormError extends Error {
  constructor(readonly reason: "form" | "kind" | "invert") {
    super(`switch_as_x: ${reason}`);
  }
}

/** HA's form of the dialog, as far as HomeAce Studio uses it. */
export type SwitchAsForm = {
  /** The kinds HA offers here that HomeAce Studio knows, in HomeAce Studio's order. */
  kinds: SwitchAsKind[];
  /** Whether the form has the field "Umkehren" at all (older HA versions may lack it). */
  hasInvert: boolean;
};

/** A select's options: plain values (HA 2026.12) or `{ value, label }` (older selectors). */
function optionValues(field: FlowFormField | undefined): unknown[] {
  const select = field?.selector.select;
  const options: unknown[] =
    isRecord(select) && Array.isArray(select.options) ? (select.options as unknown[]) : [];

  return options.map((option): unknown => (isRecord(option) ? option.value : option));
}

/**
 * Reads HA's form: its step must be `user` with the switch and the kind; the kinds come from the
 * form's own list, so an HA without one never gets it.
 *
 * @throws SwitchAsFormError `form` when HA answered something else.
 */
export function readSwitchAsForm(step: unknown): SwitchAsForm {
  let fields: FlowFormField[];
  try {
    const form = readFlowForm(step);
    if (form.kind !== SWITCH_AS_STEP) throw new SwitchAsFormError("form");
    fields = form.fields;
  } catch {
    throw new SwitchAsFormError("form");
  }
  const byName = new Map(fields.map((field) => [field.name, field]));
  if (!byName.has(FIELD.switch) || !byName.has(FIELD.kind)) throw new SwitchAsFormError("form");

  const offered = new Set(optionValues(byName.get(FIELD.kind)));

  return {
    kinds: SWITCH_AS_KINDS.filter((kind) => offered.has(kind)),
    hasInvert: byName.has(FIELD.invert),
  };
}

/**
 * The answer to HA's form, built fresh from the three known fields; nothing from a request is passed
 * through. "Umkehren" is sent only where the form has it, and true only for kinds HA uses it for.
 *
 * @throws SwitchAsFormError `kind` when this HA does not offer the kind, `invert` when it cannot invert.
 */
export function buildSwitchAsCreate({
  form,
  switchId,
  kind,
  invert,
}: {
  form: SwitchAsForm;
  switchId: string;
  kind: SwitchAsKind;
  invert: boolean;
}): Record<string, unknown> {
  if (!form.kinds.includes(kind)) throw new SwitchAsFormError("kind");
  if (invert && (!canInvert(kind) || !form.hasInvert)) throw new SwitchAsFormError("invert");

  const body: Record<string, unknown> = {
    [FIELD.switch]: switchId,
    [FIELD.kind]: kind,
  };
  if (form.hasInvert) body[FIELD.invert] = invert === true;

  return body;
}

/** The switch behind a "Schalter als …" helper and whether it inverts. */
export type SwitchAsLink = { switchId: string; invert: boolean };

/**
 * The link HA writes into the registry entry of the new entity (`options.switch_as_x`). Only these two
 * values are read; anything else in `options` (it can hold a lock's code) is never touched.
 */
export function switchAsLinkOf(entry: HaEntityRegistryEntry): SwitchAsLink | null {
  if (entry.platform !== SWITCH_AS_INTEGRATION) return null;

  const own = entry.options?.[SWITCH_AS_INTEGRATION];
  const switchId = isRecord(own) ? own.entity_id : undefined;
  if (typeof switchId !== "string" || !SWITCH_ID_PATTERN.test(switchId)) return null;

  return { switchId, invert: isRecord(own) && own.invert === true };
}

/** The kind of a "Schalter als …" helper, from its entity ID; null for one HomeAce does not know. */
export function switchAsKindOf(entityId: string): SwitchAsKind | null {
  const domain = entityId.split(".")[0];

  return isSwitchAsKind(domain) ? domain : null;
}
