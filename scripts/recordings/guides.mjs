// Clip scripts of the other guides. See index.mjs for the shape of a clip.

import { KEEP_AN_EYE_CLIPS } from "./keep-an-eye.mjs";
import { ORGANIZE_CLIPS } from "./organize.mjs";

export const GUIDE_CLIPS = [...ORGANIZE_CLIPS, ...KEEP_AN_EYE_CLIPS];
