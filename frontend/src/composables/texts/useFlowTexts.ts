import { computed, type ComputedRef } from "vue";
import { useI18n } from "vue-i18n";

import type { OptionText } from "@/utils/flow/formatValue";
import type { FlowTexts } from "@/utils/flow/toDisplayFlow";
import { BEHAVIORS } from "@/utils/flow/valueEditors";

/** Kinds of hand-made blocks with a title in `flow.titles`. */
const TITLE_KEYS = [
  "state",
  "numeric_state",
  "time",
  "time_pattern",
  "sun",
  "template",
  "event",
  "homeassistant",
  "tag",
  "conversation",
  "persistent_notification",
  "zone_trigger",
  "calendar",
  "geo_location",
  "trigger_list",
  "mqtt",
  "delay",
  "if",
  "choose",
  "repeat",
  "parallel",
  "sequence",
  "wait",
  "variables",
  "set_conversation_response",
  "service",
  "stop",
  "scene",
  "and",
  "or",
  "not",
  "zone",
  "trigger",
  "unknown",
  "state_condition",
  "numeric_state_condition",
  "time_condition",
];

/** Field and branch names with a label in `flow.labels`. */
const LABEL_KEYS = [
  "attribute",
  "from",
  "to",
  "not_from",
  "not_to",
  "for",
  "above",
  "below",
  "at",
  "hours",
  "minutes",
  "seconds",
  "event",
  "offset",
  "after_offset",
  "before_offset",
  "value_template",
  "event_type",
  "state",
  "after",
  "before",
  "weekday",
  "zone",
  "id",
  "if",
  "thenBranch",
  "else",
  "option",
  "optionConditions",
  "optionActions",
  "default",
  "count",
  "while",
  "until",
  "for_each",
  "topic",
  "payload",
  "qos",
  "encoding",
  "sequence",
  "parallel",
  "wait_template",
  "timeout",
  "continue_on_timeout",
  "area",
  "device",
  "floor",
  "label",
  "exclude",
  "delay",
  "stop",
  "error",
  "response_variable",
  "set_conversation_response",
  "no_response",
  "tag_id",
  "command",
  "notification_id",
  "update_type",
  "source",
  "calendar_event",
  "enabled",
  "whole_target",
  "whole_data",
  "whole_options",
];

/** The ways to give a value with a name in `flow.variants`. */
const VARIANT_KEYS = ["is", "isNot", "number", "entity", "time", "timeEntity"];

/** Fixed choices with a label in `flow.choices` (sun events, weekdays, …). */
const CHOICE_KEYS = [
  "sunrise",
  "sunset",
  "start",
  "shutdown",
  "mon",
  "tue",
  "wed",
  "thu",
  "fri",
  "sat",
  "sun",
  "on",
  "off",
  "zone_enter",
  "zone_leave",
  "geo_location_enter",
  "geo_location_leave",
  "calendar_start",
  "calendar_end",
  "persistent_notification_added",
  "persistent_notification_removed",
  "persistent_notification_current",
  "persistent_notification_updated",
];

/** The texts `toDisplayFlow` needs, in the current UI language. */
export function useFlowTexts(): ComputedRef<FlowTexts> {
  const { t, locale } = useI18n();

  /** What "each", "any" … of one mode are called, and what they mean. */
  function behaviorTexts(mode: string): Record<string, OptionText> {
    const values = BEHAVIORS[mode] ?? [];

    return Object.fromEntries(
      values.map((value) => [
        value,
        {
          label: t(`flow.behavior.${mode}.${value}`),
          hint: t(`flow.behavior.${mode}.${value}Hint`),
        },
      ]),
    );
  }

  return computed(() => ({
    yes: t("detail.yes"),
    no: t("detail.no"),
    days: t("flow.units.days"),
    hours: t("flow.units.hours"),
    minutes: t("flow.units.minutes"),
    seconds: t("flow.units.seconds"),
    locale: locale.value,
    percent: (value: string) => t("common.percent", { value }),
    offset: {
      none: t("flow.offset.none"),
      before: (duration: string) => t("flow.offset.beforeBy", { duration }),
      after: (duration: string) => t("flow.offset.afterBy", { duration }),
    },
    behaviors: Object.fromEntries(
      Object.keys(BEHAVIORS).map((mode) => [mode, behaviorTexts(mode)]),
    ),
    titles: Object.fromEntries(TITLE_KEYS.map((key) => [key, t(`flow.titles.${key}`)])),
    labels: Object.fromEntries(LABEL_KEYS.map((key) => [key, t(`flow.labels.${key}`)])),
    choices: Object.fromEntries(CHOICE_KEYS.map((key) => [key, t(`flow.choices.${key}`)])),
    variants: Object.fromEntries(VARIANT_KEYS.map((key) => [key, t(`flow.variants.${key}`)])),
    anyState: t("flow.anyState"),
    entity: t("flow.entity"),
    unknownEntity: t("flow.unknownEntity"),
    threshold: {
      one: ({ kind, value }) => t(`flow.threshold.${kind}`, { value }),
      two: ({ kind, from, to }) => t(`flow.threshold.${kind}`, { from, to }),
      any: t("flow.threshold.any"),
    },
    triggerIds: {
      quoted: (text: string) => t("flow.triggerId.quoted", { text }),
      none: (id: string) => t("flow.triggerId.none", { id }),
      follow: (count: number) => t("flow.triggerId.follow", { count }, count),
      usedBy: (count: number) => t("flow.triggerId.usedBy", { count }, count),
      formulaKeeps: (id: string) => t("flow.triggerId.formulaKeeps", { id }),
    },
  }));
}
