// Copied from core/helpers/hiddenText.ts by scripts/sync-core.mjs. Edit it there and run the script.
// Text helpers in the mode "password" (Fund 163): their value is shown only in their tab "Value".
// Everywhere else the server leaves it out and says so with a marker of its own, never with a word
// in the place of the value: a condition or a scene would take that word over.

/** The only domain whose values are hidden. */
export const HIDDEN_TEXT_DOMAIN = "input_text";

/** The mode of a text helper whose value everybody may see. */
const OPEN_MODE = "text";

/**
 * In a scene the hidden value stands here, sealed, in the place of `state`. The browser hands it
 * back as it came; only the server can open it.
 */
export const HIDDEN_STATE_FIELD = "homeace_hidden_state";

/**
 * Whether a text helper with this `mode` hides its value. HA names the mode with every state of the
 * helper; without one (or with one we do not know) the value stays hidden, in doubt for the password.
 */
export function isHiddenTextMode(mode: unknown): boolean {
  return mode !== OPEN_MODE;
}
