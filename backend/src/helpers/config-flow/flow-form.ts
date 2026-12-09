/**
 * HA's form in a step of a config entry dialog ("config flow"), read safely. Group and template
 * helpers both fill such forms; each builds its values from its own fixed list of fields.
 */

/** One field of HA's form, as `data_schema` describes it. */
export type FlowFormField = {
  name: string;
  required: boolean;
  default?: unknown;
  /** What HA has stored, in the options dialog. */
  suggested?: unknown;
  selector: Record<string, unknown>;
  /** A section's own fields ("additional_options"); a section has no selector. */
  fields?: FlowFormField[];
};

/** The form of one step: its `step_id` (the kind, e.g. "light") and its fields. */
export type FlowForm = { kind: string; fields: FlowFormField[] };

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function readFields(schema: unknown[]): FlowFormField[] {
  return schema.filter(isRecord).flatMap((item): FlowFormField[] => {
    if (typeof item.name !== "string") return [];

    const description = isRecord(item.description) ? item.description : {};
    const field: FlowFormField = {
      name: item.name,
      required: item.required === true,
      selector: isRecord(item.selector) ? item.selector : {},
    };
    if ("default" in item) field.default = item.default;
    if ("suggested_value" in description) field.suggested = description.suggested_value;
    if (item.type === "expandable" && Array.isArray(item.schema)) {
      field.fields = readFields(item.schema);
    }

    return [field];
  });
}

/**
 * The form of a step of HA's dialog.
 *
 * @throws Error when the answer is no form with a kind and a list of fields.
 */
export function readFlowForm(step: unknown): FlowForm {
  if (!isRecord(step) || step.type !== "form" || typeof step.step_id !== "string") {
    throw new Error("HA did not answer with a form");
  }
  if (!Array.isArray(step.data_schema)) throw new Error("HA's form has no fields");

  return { kind: step.step_id, fields: readFields(step.data_schema) };
}

/** The value HA uses for a field now: what it stored, else its default. */
export const currentOf = (field: FlowFormField): unknown => field.suggested ?? field.default;
