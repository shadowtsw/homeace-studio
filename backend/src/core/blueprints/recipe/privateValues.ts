// Copied from core/blueprints/recipe/privateValues.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { ENTITY_ID } from "../../entityId";
import { entityIdsAsValue, isEntityValueKey } from "../form/entityValues";
import { isInputRef, isTemplate, walk } from "../import/tree";
import { hiddenSecrets } from "./hiddenSecrets";
import { PRIVATE_KIND, type PrivateKind } from "./privateBit";
import { isContactPlace, isThingText, notifyKindOf } from "./privateContacts";
import {
  finding,
  findingsInFormula,
  findingsInText,
  findingsInWords,
  isPersonal,
  secretOf,
  thingOf,
  type Finding,
} from "./privateText";
import { SECRET_LOOK, secretLookOf } from "./secretName";

/**
 * What a value gives away by the place it stands at (`privateBits.ts`): under `password` any text is
 * a secret, under `data.target` a contact. The rules in their order; the first that answers has it.
 */

/** A value and its dotted place: in the flow, or where a default would stand there. */
type Placed = { key: string; path: string; value: unknown };
/** Null: another place, the next rule looks. An empty list: this one, and nothing personal in it. */
type Rule = (placed: Placed) => Finding[] | null;

/**
 * HA's own ID of a registry entry, as newer device blocks name their entity: it holds only in this
 * home, so it is named like an entity ID (0.17 demo finding 5; before, it went out unnamed).
 */
const REGISTRY_ID = /^[0-9a-f]{32}$/;
const ID_KEYS: ReadonlyMap<string, PrivateKind> = new Map<string, PrivateKind>([
  ["entity_id", PRIVATE_KIND.entity],
  ["device_id", PRIVATE_KIND.device],
  ["area_id", PRIVATE_KIND.area],
  ["floor_id", PRIVATE_KIND.floor],
  ["label_id", PRIVATE_KIND.label],
  // The short scene step, `- scene: scene.x`
  ["scene", PRIVATE_KIND.entity],
]);
const ACTION_KEYS: ReadonlySet<string> = new Set(["action", "service"]);
/** Where HA keeps a block's own name, which HomeAce shows as its description. */
const DESCRIPTION_KEY = "alias";
const WEBHOOK_KEY = "webhook_id";
const COORDINATE_KEYS: ReadonlySet<string> = new Set(["latitude", "longitude"]);
const AUTHORIZATION_KEY = /^authorization$/i;
/** The kind of login before the secret itself: "Basic dXNlcjpwYXNz". */
const LOGIN_KIND = /^(?:basic|bearer|digest|token)\s+(?=\S)/i;
const DIGITS = /^\d{3,}$/;

const RULES: readonly Rule[] = [
  formula,
  contact,
  entityAsValue,
  idUnderItsKey,
  notifyService,
  webhook,
  coordinate,
  secret,
  blockDescription,
  anyText,
];

/**
 * Every personal thing in a tree, with its path inside the tree.
 *
 * @param base - The place the tree stands at, for the rules; "" for a whole flow.
 */
export function findingsInTree({
  tree,
  base = "",
  add,
}: {
  tree: unknown;
  base?: string;
  add: (found: Finding, path: string) => void;
}): void {
  walk(tree, (value, path) => {
    if (isInputRef(value)) return false;

    const place = [base, path].filter(Boolean).join(".");
    const found = findingsAt({ key: lastPart(place), path: place, value });
    found?.forEach((item) => add(item, path));
    // Only ever beside what the rules found: nothing they name falls away
    for (const item of hiddenSecrets({ path: place, value })) {
      const isNamed = found?.some(({ kind, value }) => kind === item.kind && value === item.value);
      if (!isNamed) add(item, path);
    }
    return found === null;
  });
}

/** Whether an action's name stands there ("actions.0.action"). */
export function isActionPlace(path: string): boolean {
  return ACTION_KEYS.has(lastPart(path));
}

function lastPart(path: string): string {
  return path.split(".").at(-1) ?? "";
}

function findingsAt(placed: Placed): Finding[] | null {
  for (const rule of RULES) {
    const found = rule(placed);
    if (found) return found;
  }
  return null;
}

function formula({ value }: Placed): Finding[] | null {
  return isTemplate(value) ? findingsInFormula(value) : null;
}

/** Whom a message goes to: an address, a number, a chat ID (finding 4); an entity stays one. */
function contact({ path, value }: Placed): Finding[] | null {
  if (!isContactPlace(path) || (typeof value !== "string" && typeof value !== "number"))
    return null;
  const text = String(value);
  if (text === "") return [];

  return [isThingText(text) ? thingOf(text) : finding({ kind: PRIVATE_KIND.contact, value: text })];
}

/**
 * A helper in place of a value (R36-7): `at: input_datetime.x`, `above: input_number.x`; in a list
 * of times each one on its own.
 */
function entityAsValue({ key, value }: Placed): Finding[] | null {
  if (!isEntityValueKey(key)) return null;
  const items = Array.isArray(value) ? value : [value];
  const ids = items.flatMap((item) => entityIdsAsValue({ key, value: item })).filter(isPersonal);

  return ids.length > 0 ? ids.map(thingOf) : null;
}

function idUnderItsKey({ key, value }: Placed): Finding[] | null {
  const kind = ID_KEYS.get(key);
  if (!kind) return null;
  const ids = idsOf(value);
  if (kind !== PRIVATE_KIND.entity) return ids.map((id) => finding({ kind, value: id }));

  return ids.filter((id) => ENTITY_ID.test(id) || REGISTRY_ID.test(id)).map(thingOf);
}

function notifyService({ key, value }: Placed): Finding[] | null {
  if (!ACTION_KEYS.has(key) || typeof value !== "string") return null;
  const kind = notifyKindOf(value);

  return kind && [finding({ kind, value })];
}

function webhook({ key, value }: Placed): Finding[] | null {
  if (key !== WEBHOOK_KEY || typeof value !== "string" || value === "") return null;

  return [finding({ kind: PRIVATE_KIND.webhook, value })];
}

function coordinate({ key, value }: Placed): Finding[] | null {
  if (!COORDINATE_KEYS.has(key) || (typeof value !== "number" && !isNumberText(value))) return null;

  return [finding({ kind: PRIVATE_KIND.coordinates, value: String(value) })];
}

/**
 * A key that says so (`secretName.ts`), also with digits only (`password: 1234`); the ID of a thing
 * is none, it is named as a thing.
 */
function secret({ key, value }: Placed): Finding[] | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const look = secretLookOf(key);
  const text = AUTHORIZATION_KEY.test(key) ? String(value).replace(LOGIN_KIND, "") : String(value);
  if (!look || (look === SECRET_LOOK.digits && !DIGITS.test(text))) return null;

  return text === "" || isThingText(text) ? null : [secretOf(text)];
}

/** A block's description (HA's alias, 0.17.0 Fund 17) is words: things named inside count too. */
function blockDescription({ key, value }: Placed): Finding[] | null {
  return key === DESCRIPTION_KEY && typeof value === "string" ? findingsInWords(value) : null;
}

function anyText({ key, value }: Placed): Finding[] | null {
  if (typeof value !== "string") return null;
  const isThing = !ACTION_KEYS.has(key) && isThingText(value);

  return [...(isThing ? [thingOf(value)] : []), ...findingsInText(value)];
}

function idsOf(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [value];
  return values.filter(
    (id): id is string =>
      typeof id === "string" && id !== "" && id !== "all" && !isTemplate(id) && isPersonal(id),
  );
}

function isNumberText(value: unknown): boolean {
  return typeof value === "string" && /^-?\d{1,3}\.\d{3,}$/.test(value.trim());
}
