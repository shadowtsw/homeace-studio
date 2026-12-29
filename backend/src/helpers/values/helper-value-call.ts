import {
  HELPER_VALUE_COMMAND,
  type HelperValueCommand,
  type ValueHelperKind,
} from "../../core/helpers/helperValue";
import type { CheckedHelperInput } from "../../core/helpers/helperValueCheck";
import type { HelperServiceCall } from "./helper-values.repository";

const SET_VALUE = "set_value";

/** HA's service for "set", by kind. A timer has none: it is started. */
const SET_SERVICES: Record<Exclude<ValueHelperKind, "timer">, string> = {
  input_number: SET_VALUE,
  input_text: SET_VALUE,
  input_select: "select_option",
  input_datetime: "set_datetime",
  counter: SET_VALUE,
};

export type HelperCallOptions = {
  kind: ValueHelperKind;
  command: HelperValueCommand;
  /** From `checkHelperValue`, never what came from outside. */
  input: CheckedHelperInput;
};

/**
 * The one service call behind a checked command. Domain, service and field names are all fixed here;
 * a request only ever adds the checked value.
 */
export function helperCallOf({ kind, command, input }: HelperCallOptions): HelperServiceCall {
  if (command === HELPER_VALUE_COMMAND.set && kind !== "timer") {
    return { domain: kind, service: SET_SERVICES[kind], data: setDataOf({ kind, input }) };
  }

  // The other commands are named like HA's services; only "start" may have a duration
  return { domain: kind, service: command, data: input === null ? {} : { duration: input } };
}

function setDataOf({
  kind,
  input,
}: Pick<HelperCallOptions, "kind" | "input">): Record<string, unknown> {
  if (kind === "input_select") return { option: input };
  if (typeof input === "object") return { ...input };

  return { value: input };
}
