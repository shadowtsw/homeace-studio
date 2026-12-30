/**
 * Attributes that open something, whatever an integration calls them: a camera, a picture, an account.
 * A media player alone has its token three times (`access_token`, `entity_picture` and
 * `entity_picture_local`), so names and values are told by how they look, not by a list of names.
 */

/** Words of a secret inside a name, also in one word ("AccessToken"); not "total_tokens" or "secretary". */
const SECRET_NAME =
  /token(?!s|i[sz])|secret(?!ar)|passw(?:or)?d|passwort|passphrase|credential|(?:api|access|auth|private|encryption)[\s_-]?key/i;
/** Something about the secret, not the secret itself: "token_expires", "password_required". */
const ABOUT_A_SECRET =
  /[\s_-](?:age|count|expir(?:ed|es|y|ation)|expires?_(?:at|in)|length|required|status|type|valid)$/i;

/** HA's own names for a picture's address, also while there is none. */
const PICTURE_NAME = /^entity_picture/i;
/** A picture by any other name is one only when its value is an address ("picture_mode" is a setting). */
const SOME_PICTURE = /picture/i;
const ADDRESS = /^(?:[a-z][a-z0-9+.-]*:|\.{0,2}\/)\S+$/i;

/** `?token=…`, `&api_key=…`, `?authSig=…` */
const KEY_IN_ADDRESS = /[?&#;][\w.-]*(?:token|key|sig|signature|secret|passwd|password)=[^&\s]/i;
/** `rtsp://user:password@camera`; the port of `http://host:8123/a@b` is none. */
const LOGIN_IN_ADDRESS = /\/\/[^\s/:@]*:(?!\d{1,5}(?:[/?#]|$))[^\s@]*@/;

/**
 * Whether an attribute must stay in the backend. Yes or no is never a secret; a number can be one
 * ("password": 1234).
 *
 * @example isSecretAttribute("entity_picture_local", "/api/media_player_proxy/x?token=a") // true
 * @example isSecretAttribute("picture_mode", "cinema") // false
 */
export function isSecretAttribute(name: string, value: unknown): boolean {
  if (PICTURE_NAME.test(name)) return true;
  if (typeof value === "boolean") return false;
  if (SECRET_NAME.test(name) && !ABOUT_A_SECRET.test(name)) return true;
  if (typeof value !== "string") return false;
  if (SOME_PICTURE.test(name) && ADDRESS.test(value)) return true;

  return KEY_IN_ADDRESS.test(value) || LOGIN_IN_ADDRESS.test(value);
}
