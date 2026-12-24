import type { ScheduleBlock } from "@/core/schedules/scheduleBlocks";

/** Why something did not happen; the components say it in the user's language. */
export type ScheduleEditorProblem = {
  code:
    | "order"
    | "tooLong"
    | "overlap"
    | "startAfterEnd"
    | "badTime"
    | "tooManyBlocks"
    | "noHour"
    | "dayNotFree"
    | "extraKey"
    | "extraReserved"
    | "extraTaken"
    | "extraNumber"
    | "extraText"
    | "tooManyExtras";
  /** The block an overlap hits. */
  hit?: ScheduleBlock;
  /** The extra concerned. */
  key?: string;
  /** The day concerned (0 = Monday). */
  day?: number;
  /** "start" / "end": the time field to mark. */
  field?: "start" | "end";
};
