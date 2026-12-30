import { useI18n } from "vue-i18n";

import { momentText, type MomentTexts } from "@/utils/momentText";

import { useToday } from "./useToday";

/** @returns null when the text is no moment, date or time. */
export type MomentText = (moment: {
  state: string;
  /** It is a date or a time by its kind; a text may look like one without being it. */
  isDate: boolean;
}) => string | null;

/** A moment as people say it, in the UI language: "Heute, 23:28", "24. Dez.", "07:00". */
export function useMomentText(): MomentText {
  const { t, locale } = useI18n();
  const today = useToday();

  const texts = (): MomentTexts => ({
    today: t("moment.today"),
    yesterday: t("moment.yesterday"),
    tomorrow: t("moment.tomorrow"),
    at: ({ day, time }) => t("moment.at", { day, time }),
  });

  return ({ state, isDate }) =>
    momentText({ state, isDate, now: today.value, locale: locale.value, texts: texts() });
}
