import { applyDecorators } from "@nestjs/common";
import { IsOptional, Matches } from "class-validator";

/** A random name the page makes for each trial; only ever compared. */
const TRIAL_ID = /^[a-z0-9-]{8,64}$/i;

/** The trial a preview or its way back belongs to; missing from a page from before 0.18. */
export function IsTrialId(): PropertyDecorator {
  return applyDecorators(IsOptional(), Matches(TRIAL_ID));
}
