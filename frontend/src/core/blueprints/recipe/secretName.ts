// Copied from core/blueprints/recipe/secretName.ts by scripts/sync-core.mjs. Edit it there and run the script.
/**
 * Whether a name says that its value is a secret: a key of the flow (`api_key`, `X-Api-Key`,
 * `accessToken`), the key of an ingredient (`keyFromName`: "Código" → "co_digo") or the name people
 * gave it, in the app's languages. In doubt a secret: one row too many costs a look, one too few a
 * password. (`secretAttributes.ts` is the stricter sister for the attributes HA reports.)
 */

/** What the value has to look like: anything, or a number of at least three digits. */
export const SECRET_LOOK = { any: "any", digits: "digits" } as const;
export type SecretLook = (typeof SECRET_LOOK)[keyof typeof SECRET_LOOK];

/** How much of a name is looked at; nobody writes one that long. */
const CHECKED_MAX = 500;
/** Where a word starts in "accessToken" and "AlarmPIN". */
const NEXT_WORD = /([\p{Ll}\d])(\p{Lu})/gu;
/** The accents NFKD takes off their letters. */
const ACCENTS = /\p{M}+/gu;
const NO_LETTER = /[^\p{L}\d]+/gu;

/**
 * Words on their own, singular and plural, as `wordsOf` writes them: no accents, "_" between them
 * ("ключей" loses its "й" too).
 * Not "tokens": "max_tokens: 150" is the length of an AI's answer.
 */
const WORDS = [
  "token|passwords?|passwd|pass|pwd|passphrases?|psk|t?otp|jwt|secrets?|bearer|auth|authorization",
  "credentials?|apikeys?|(api|access|auth|private|encryption|security|network|wi_?fi|wlan)_?keys?",
  "geheim(nis|nisse|wort|zahl|zahlen)|zugangsdaten|passwoerter|kennwoerter",
  "mots?_de_passe|mdp|cles?|jetons?|identifiants?|secrets?|secre_?tes?",
  "contrasen_?as?|claves?|co_?digos?|secretos?|credenciales",
  "парол[а-я]*|ключ(и|а|еи|ом)?|токен|секрет[а-я]*",
].join("|");
/** Words that end a longer one too: "Alarmcode", "WLAN-Schlüssel", "Digicode". */
const ENDINGS = "codes?|passwort|kennwort|schluessel|код(ы|а)?";
const SECRET = new RegExp(`(^|_)(${WORDS}|[a-zа-я]*(${ENDINGS}))\\d*($|_)`);
/** Only with digits a secret: a map has pins too ("map_first_pin: Zone.Home"), a board pin 12. */
const PIN = /(^|_)(pin|пин)[0-9]*($|_)/;

/**
 * @returns What a value under this name has to look like to be a secret; null when the name says
 *   nothing about one.
 *
 * @example secretLookOf("Clé wifi") // "any"
 * @example secretLookOf("PIN Haustür") // "digits"
 * @example secretLookOf("brightness") // null
 */
export function secretLookOf(name: string): SecretLook | null {
  const words = wordsOf(name);
  if (SECRET.test(words)) return SECRET_LOOK.any;

  return PIN.test(words) ? SECRET_LOOK.digits : null;
}

/** "WLAN-Schlüssel" → "wlan_schluessel", "X-Api-Key" → "x_api_key", "Código" → "codigo". */
function wordsOf(name: string): string {
  return name
    .slice(0, CHECKED_MAX)
    .normalize("NFC")
    .replace(NEXT_WORD, "$1_$2")
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .normalize("NFKD")
    .replace(ACCENTS, "")
    .replace(NO_LETTER, "_");
}
