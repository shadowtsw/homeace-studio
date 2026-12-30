import { useI18n } from "vue-i18n";

import { formatWithUnit } from "@/utils/formatNumber";
import { momentText, type MomentTexts } from "@/utils/momentText";

import { useStateText } from "./useStateText";
import { useStateWords } from "./useStateWords";
import { useToday } from "./useToday";

/** The state of an entity as the lists show it. */
export type CurrentStateText = (entity: {
  entityId: string;
  state: string;
  /** The value of a password helper: only the word for "hidden" shows. */
  isStateHidden?: boolean;
  unit?: string | null;
  /** An event entity's last event (`EntityOption.eventType`). */
  eventType?: string;
}) => string;

const DOMAIN_SEPARATOR = ".";
/** Kinds whose state is a date or a time, without a time zone. */
const DATE_DOMAINS = ["date", "input_datetime", "time"];
const DATE_SENSOR = "sensor.date";
/** The attribute of an event entity that says what came. */
const EVENT_TYPE = "event_type";
/** Between what came and when, as in the list's other lines. */
const SEPARATOR = " · ";

/**
 * What an entity is right now: a state in HA's words, a value with its unit ("21,3 °C"), a moment
 * ("Heute, 23:28"). Only for what it is now: in a flow a moment stays what is compared. An event
 * entity says what came and when, like HA ("2_short_release · Heute, 23:47", finding 11): the kind in
 * HA's word where HA has one (Matter "Einfachdruck"), else as HA shows it (Zigbee2MQTT's raw words).
 */
export function useCurrentStateText(): CurrentStateText {
  const { t, locale } = useI18n();
  const stateText = useStateText();
  const lookup = useStateWords();
  const today = useToday();

  const isDate = (entityId: string): boolean =>
    DATE_DOMAINS.includes(entityId.split(DOMAIN_SEPARATOR)[0] ?? "") ||
    lookup.value.placesOf(entityId).includes(DATE_SENSOR);

  const percent = (value: string): string => t("common.percent", { value });

  const texts = (): MomentTexts => ({
    today: t("moment.today"),
    yesterday: t("moment.yesterday"),
    tomorrow: t("moment.tomorrow"),
    at: ({ day, time }) => t("moment.at", { day, time }),
  });

  return ({ entityId, state, isStateHidden = false, unit = null, eventType }) => {
    if (isStateHidden) return t("common.valueHidden");

    const text = stateText({ state, of: { entityIds: [entityId] } });

    if (text !== state) return text;
    if (unit) return formatWithUnit({ value: state, unit, locale: locale.value, percent });

    const now = today.value;
    const moment = { state, isDate: isDate(entityId), now, locale: locale.value, texts: texts() };

    const shown = momentText(moment) ?? state;
    if (eventType === undefined) return shown;

    const kind = stateText({
      state: eventType,
      of: { entityIds: [entityId], attribute: EVENT_TYPE },
    });
    return `${kind}${SEPARATOR}${shown}`;
  };
}
