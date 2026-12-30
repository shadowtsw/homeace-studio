// Copied from core/attributes/secretAttributes.ts by scripts/sync-core.mjs. Edit it there and run the script.
/**
 * Attributes that open something, whatever an integration calls them: a camera, a picture, an account.
 * A media player alone has its token three times (`access_token`, `entity_picture` and
 * `entity_picture_local`), so names and values are told by how they look, not by a list of names.
 * The backend leaves them out where it offers attributes (in doubt too: a formula can still name one),
 * the scene editor shows "verdeckt" in the place of the value.
 */

/**
 * How much of a name or a value is looked at; HA sets no limit. Far more than what is ever passed on
 * (`VALUE_MAX_LENGTH`), so nothing that is shown goes unseen.
 */
const CHECKED_MAX = 2000;

/** Words of a secret inside a name, also in one word ("AccessToken"); not "total_tokens" or "secretary". */
const SECRET_NAME =
  /token(?!s|i[sz])|secret(?!ar|[\s_-]santa)|passw(?:or)?d|passwort|passphrase|credential|(?:api|access|auth|private|encryption)[\s_-]?key/i;
/** Short words that are one only on their own: "pin" and "user_pin", not "spinning". */
const SECRET_WORD =
  /(?:^|[^a-z])(?:bearer|cookies?|jwt|pass[\s_-]?code|pin(?:code)?|psk|pwd|session[\s_-]?id|t?otp|webhook[\s_-]?(?:id|url))(?![a-z])/i;
/** Something about the secret, not the secret itself: "token_expires", "password_required". */
const ABOUT_A_SECRET =
  /[\s_-](?:age|changed|count|expir(?:ed|es|y|ation)|expires?_(?:at|in)|length|required|status|strength|type|until|valid)$|^last[\s_-].*[\s_-]refresh$/i;
/** Where a word starts in "sessionId". */
const NEXT_WORD = /([a-z\d])([A-Z])/g;

/** HA's own names for a picture's address, also while there is none. */
const PICTURE_NAME = /^entity_picture/i;
/** A picture by any other name is one only when its value is an address ("picture_mode" is a setting). */
const SOME_PICTURE = /picture/i;
const ADDRESS = /^(?:[a-z][a-z0-9+.-]*:|\.{0,2}\/)\S+$/i;
/** A whole picture written as a text. */
const PICTURE_DATA = /\bdata:image\//i;

/** `?token=…`, `&api_key=…`, `?authSig=…`, `&code=…` */
const KEY_PARAMETER =
  /[?&#;](?:[\w.-]*(?:token|key|sig|signature|secret|passwd|password)|auth|code|jwt|pass|pwd|session(?:_?id)?)=[^&\s]/i;
/** What makes a word without "/" an address: "example.org?token=…", "?token=…"; not "Song?token=…". */
const ADDRESS_START = /[.:]|^[?&#;]/;

/** `//user:` of a login in an address; the port of `http://host:8123/a@b` is none. */
const LOGIN_START = /\/\/[^/:]*:(?!\d{1,5}[/?#])/;
const LOGIN_END = "@";
/** A port, perhaps cut in half, at the very end of what is looked at. */
const PORT_AT_END = /:\d{0,5}$/;

/**
 * Whether an attribute's value is not to be shown. Yes or no is never a secret; a number can be one
 * ("password": 1234).
 *
 * @example isSecretAttribute("entity_picture_local", "/api/media_player_proxy/x?token=a") // true
 * @example isSecretAttribute("picture_mode", "cinema") // false
 */
export function isSecretAttribute(name: string, value: unknown): boolean {
  // No name of an attribute; none that long is ever passed on
  if (name.length > CHECKED_MAX) return true;
  if (PICTURE_NAME.test(name)) return true;
  if (typeof value === "boolean") return false;
  if (isSecretName(name)) return true;
  if (typeof value !== "string") return false;

  const text = value.slice(0, CHECKED_MAX);
  if (PICTURE_DATA.test(text) || (SOME_PICTURE.test(name) && ADDRESS.test(text))) return true;

  // The end of a login may lie behind what is looked at, its start in what is shown
  return (
    hasKey(text) || hasLogin(text === value ? text : text.replace(PORT_AT_END, "") + LOGIN_END)
  );
}

function isSecretName(name: string): boolean {
  const words = name.replace(NEXT_WORD, "$1_$2");

  return (SECRET_NAME.test(name) || SECRET_WORD.test(words)) && !ABOUT_A_SECRET.test(words);
}

/** A key among the parameters of an address; a title like "Song?token=love" is none. */
function hasKey(text: string): boolean {
  const path = text.indexOf("/");
  if (path >= 0 && KEY_PARAMETER.test(text.slice(path))) return true;

  return text.split(/\s+/).some((word) => {
    const start = word.search(ADDRESS_START);
    return start >= 0 && KEY_PARAMETER.test(word.slice(start));
  });
}

/** `rtsp://user:password@camera`: read piece by piece, so the time grows with the length only. */
function hasLogin(text: string): boolean {
  return text.split(/\s+/).some((word) =>
    word
      .split(LOGIN_END)
      .slice(0, -1)
      .some((piece) => LOGIN_START.test(piece)),
  );
}
