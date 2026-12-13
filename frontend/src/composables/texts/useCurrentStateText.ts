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
  unit?: string | null;
  /** Event entities: what happened last, named beside the moment as HA does (0.17-Fund 12). */
  eventType?: string;
}) => string;

const DOMAIN_SEPARATOR = ".";
/** Kinds whose state is a date or a time, without a time zone. */
const DATE_DOMAINS = ["date", "input_datetime", "time"];
const DATE_SENSOR = "sensor.date";

/**
 * What an entity is right now: a state in HA's words, a value with its unit ("21,3 °C"), a moment
 * ("Heute, 23:28"). Only for what it is now: in a flow a moment stays what is compared.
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

  return ({ entityId, state, unit = null, eventType }) => {
    const text = stateText({ state, of: { entityIds: [entityId] } });

    if (text !== state) return text;
    if (unit) return formatWithUnit({ value: state, unit, locale: locale.value, percent });

    const now = today.value;
    const moment = { state, isDate: isDate(entityId), now, locale: locale.value, texts: texts() };

    const when = momentText(moment);
    if (when && eventType) return t("moment.withEvent", { moment: when, event: eventType });
    return when ?? state;
  };
}
