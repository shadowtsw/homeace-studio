// Every clip script, in the order they are filmed. A tutorial page names a clip by `name`
// (<Clip name="…">); scripts/check-site.mjs checks that both sides match.
//
// Each clip: `name`, `view` (size and light or dark), optional `stored` (local storage before the
// page opens), optional `crop`, `readme: true` for the GIFs of the README, `prepare(page)` before
// filming and `record(hand)` while filming (see createHand in film.mjs).

import { AUTOMATION_CLIPS } from "./automations.mjs";
import { BLUEPRINT_CLIPS } from "./blueprints.mjs";
import { GET_STARTED_CLIPS } from "./get-started.mjs";
import { GUIDE_CLIPS } from "./guides.mjs";
import { README_CLIPS } from "./readme.mjs";

export const CLIPS = [
  ...README_CLIPS,
  ...GET_STARTED_CLIPS,
  ...AUTOMATION_CLIPS,
  ...BLUEPRINT_CLIPS,
  ...GUIDE_CLIPS,
];
