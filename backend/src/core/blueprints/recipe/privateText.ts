// Copied from core/blueprints/recipe/privateText.ts by scripts/sync-core.mjs. Edit it there and run the script.
import {
  ENTITY_ID,
  ENTITY_ID_IN_FORMULA,
  ENTITY_ID_IN_TEXT,
  SHARED_ENTITIES,
} from "../../entityId";
import { PRIVATE_KIND, type PrivateBit, type PrivateKind } from "./privateBit";
import { contactsInText, isThingText } from "./privateContacts";

/** What a text gives away (`privateBits.ts`): addresses, keys, contacts and things named in it. */

/** A bit without its place, which only the caller knows. */
export type Finding = Omit<PrivateBit, "id" | "where">;

const URL = /\bhttps?:\/\/[^\s'"<>`{}|\\^]+/gi;
/** The same names in an address's query (`?token=…`). */
const SECRET_PARAM =
  /^(.*_)?(token|password|passwd|pass|pwd|secret|api_?key|apikey|key|sig|signature|auth|code)$/i;
/** `Bearer abc…` in a header text. */
const BEARER = /\bbearer\s+([A-Za-z0-9._~+/=-]{8,})/gi;
/** A long run of letters and digits mixed, like a generated key. */
const RANDOM_RUN = /[A-Za-z0-9_+/=-]{24,}/g;

/** One thing found, as it is written; the marks are false unless given. */
export function finding(found: Pick<Finding, "kind" | "value"> & Partial<Finding>): Finding {
  return { isFormula: false, isStrong: false, ...found };
}

/** Text in words or a value: addresses, keys in them, bearer tokens, contacts, long random runs. */
export function findingsInText(text: string): Finding[] {
  const found: Finding[] = [];
  let rest = text;
  for (const [address] of text.matchAll(URL)) {
    rest = rest.replace(address, " ");
    const base = address.split(/[?#]/)[0] ?? address;
    found.push(finding({ kind: PRIVATE_KIND.url, value: base }));
    found.push(...secretsInAddress(address).map(secretOf));
  }
  for (const [match, key = ""] of rest.matchAll(BEARER)) {
    found.push(secretOf(key));
    rest = rest.replace(match, " ");
  }
  for (const contact of contactsInText(rest)) {
    found.push(finding({ kind: PRIVATE_KIND.contact, value: contact }));
  }
  const runs = [...rest.matchAll(RANDOM_RUN)].map(([run]) => run);
  found.push(...runs.filter(looksRandom).map(secretOf));

  return found;
}

/** Words people read (a name, a description): what is in any text, and things named inside. */
export function findingsInWords(text: string): Finding[] {
  const things = [...text.matchAll(ENTITY_ID_IN_TEXT)]
    .map((match) => match[1] ?? "")
    .filter(isThingText);

  return [...findingsInText(text), ...things.map(thingOf)];
}

/** A formula: the things it reads, and what is in any text. */
export function findingsInFormula(template: string): Finding[] {
  return [...entitiesInFormula(template).map(thingOf), ...findingsInText(template)].map(
    (found) => ({ ...found, isFormula: true }),
  );
}

export function secretOf(value: string): Finding {
  return finding({ kind: PRIVATE_KIND.secret, value, isStrong: true });
}

export function thingOf(entityId: string): Finding {
  return finding({ kind: kindOfEntity(entityId), value: entityId });
}

/** The values of a query that carry a key (`?token=…&user=…` → the token). */
function secretsInAddress(address: string): string[] {
  const query = address.split("#")[0]?.split("?")[1];
  if (!query) return [];
  const secrets: string[] = [];
  for (const pair of query.split("&")) {
    const [name = "", value = ""] = pair.split("=");
    if (value !== "" && (SECRET_PARAM.test(name) || looksRandom(value))) secrets.push(value);
  }
  return secrets;
}

/** Letters and digits mixed, no words: a generated key, not `turn_on_all_lights_in_the_house`. */
function looksRandom(text: string): boolean {
  if (text.length < 24 || ENTITY_ID.test(text)) return false;
  const digits = (text.match(/[0-9]/g) ?? []).length;
  const letters = (text.match(/[A-Za-z]/g) ?? []).length;
  if (digits < 4 || letters < 4) return false;
  // Words are long runs of letters; a key changes between letters and digits often
  const changes = (text.match(/[A-Za-z][0-9]|[0-9][A-Za-z]/g) ?? []).length;
  return changes >= 4;
}

function entitiesInFormula(template: string): string[] {
  const ids = new Set<string>();
  for (const match of template.matchAll(ENTITY_ID_IN_FORMULA)) {
    const id = match[1] ?? match[2] ?? match[3] ?? "";
    if (isPersonal(id)) ids.add(id);
  }
  return [...ids];
}

/** False for what every home has (`sun.sun`, `zone.home`). */
export function isPersonal(id: string): boolean {
  return !SHARED_ENTITIES.has(id);
}

function kindOfEntity(entityId: string): PrivateKind {
  if (entityId.startsWith("person.")) return PRIVATE_KIND.person;
  if (entityId.startsWith("zone.")) return PRIVATE_KIND.zone;
  return PRIVATE_KIND.entity;
}
