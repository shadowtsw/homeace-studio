// Copied from core/blueprints/recipe/privateBits.ts by scripts/sync-core.mjs. Edit it there and run the script.
import {
  ENTITY_ID,
  ENTITY_ID_IN_FORMULA,
  ENTITY_ID_IN_TEXT,
  SHARED_ENTITIES,
} from "../../entityId";
import { entityIdsAsValue, isEntityValueKey } from "../form/entityValues";
import { contactsInText, isContactPlace, isThingText, notifyKindOf } from "./privateContacts";
import type { Recipe } from "./recipe";
import { isInputRef, isTemplate, walk } from "../import/tree";

/**
 * "Bevor es rausgeht" (0.17, sharing an own blueprint): what in a blueprint belongs to one home and
 * should not leave it unseen. Fixed IDs of things, people and zones, the phone of a notification,
 * notify services and contacts (`privateContacts.ts`), webhook IDs, addresses, coordinates and text
 * that looks like a key. Lines, no verdict: the user
 * makes each one an ingredient or lets it go on purpose. `haveALook` answers another question (what
 * a blueprint from outside may do); this one looks at what goes out.
 */

export const PRIVATE_KIND = {
  entity: "entity",
  device: "device",
  area: "area",
  floor: "floor",
  label: "label",
  person: "person",
  zone: "zone",
  /** `notify.mobile_app_<phone>`: names one person's phone. */
  phone: "phone",
  /** Any other notify service of the home's own (`notify.telegram_max`). */
  notify: "notify",
  /** How a person is reached: an e-mail address, a phone number, a chat ID. */
  contact: "contact",
  webhook: "webhook",
  url: "url",
  coordinates: "coordinates",
  /** A key, token or password, or text that looks like one. */
  secret: "secret",
} as const;
export type PrivateKind = (typeof PRIVATE_KIND)[keyof typeof PRIVATE_KIND];

/** Where a bit sits: in the flow, in an ingredient's default, or in words (header, ingredient). */
export const PRIVATE_IN = {
  flow: "flow",
  default: "default",
  words: "words",
} as const;
export type PrivateIn = (typeof PRIVATE_IN)[keyof typeof PRIVATE_IN];

export type PrivateWhere =
  /** `path` dotted in the recipe's flow ("actions.0.data.url"). */
  | { in: typeof PRIVATE_IN.flow; path: string }
  /** `path` dotted inside the default of the ingredient `ingredient` ("" for the whole default). */
  | { in: typeof PRIVATE_IN.default; ingredient: string; path: string }
  /** The blueprint's name or description (`ingredient` null), or an ingredient's name or words. */
  | { in: typeof PRIVATE_IN.words; ingredient: string | null; field: "name" | "description" };

export type PrivateBit = {
  /** Stable while the recipe stays the same: kind, place and value. */
  id: string;
  kind: PrivateKind;
  /** The text as it stands in the blueprint (an address without its query), at most 120 characters. */
  value: string;
  where: PrivateWhere;
  /** Inside a formula: only changed by hand in the flow. */
  isFormula: boolean;
  /** A key, token or password: who has the file may get into the home with it. */
  isStrong: boolean;
};

export type PrivateBits = { bits: PrivateBit[]; hiddenCount: number };

/** More are counted, not listed; keys first, so none hides behind the others. */
export const MAX_PRIVATE_BITS = 100;
const MAX_VALUE_LENGTH = 120;

/**
 * HA's own ID of a registry entry, as newer device blocks name their entity: it holds only in this
 * home, so it is named like an entity ID (0.17 demo finding 5; before, it went out unnamed).
 */
const REGISTRY_ID = /^[0-9a-f]{32}$/;
const ID_KEYS: Record<string, PrivateKind> = {
  entity_id: PRIVATE_KIND.entity,
  device_id: PRIVATE_KIND.device,
  area_id: PRIVATE_KIND.area,
  floor_id: PRIVATE_KIND.floor,
  label_id: PRIVATE_KIND.label,
  // The short scene step, `- scene: scene.x`
  scene: PRIVATE_KIND.entity,
};
const ACTION_KEYS: ReadonlySet<string> = new Set(["action", "service"]);
/** Where HA keeps a block's own name, which HomeAce shows as its description. */
const DESCRIPTION_KEY = "alias";
const COORDINATE_KEYS: ReadonlySet<string> = new Set(["latitude", "longitude"]);
const URL = /\bhttps?:\/\/[^\s'"<>`{}|\\^]+/gi;
/** A key whose value is a secret: `token`, `api_key`, `password`, `client_secret`, `bearer` … */
const SECRET_KEY =
  /(^|_)(token|password|passwd|pass|pwd|secret|api_?key|apikey|bearer|auth|credentials?)($|_)/i;
/** The same names in an address's query (`?token=…`). */
const SECRET_PARAM =
  /^(.*_)?(token|password|passwd|pass|pwd|secret|api_?key|apikey|key|sig|signature|auth|code)$/i;
/** `Bearer abc…` in a header text. */
const BEARER = /\bbearer\s+([A-Za-z0-9._~+/=-]{8,})/gi;
/** A long run of letters and digits mixed, like a generated key. */
const RANDOM_RUN = /[A-Za-z0-9_+/=-]{24,}/g;

/** Everything personal in an own blueprint, keys first, at most `MAX_PRIVATE_BITS`. */
export function privateBitsIn(recipe: Recipe): PrivateBits {
  const found = new Map<string, PrivateBit>();
  const add = (bit: Omit<PrivateBit, "id">) => {
    const value = bit.value.slice(0, MAX_VALUE_LENGTH);
    const id = `${bit.kind}|${whereKey(bit.where)}|${value}`;
    if (!found.has(id)) found.set(id, { ...bit, value, id });
  };

  walkTree(recipe.flow, (path) => ({ in: PRIVATE_IN.flow, path }), add);
  for (const ingredient of recipe.ingredients) {
    if (ingredient.default !== undefined) {
      walkTree(
        ingredient.default,
        (path) => ({ in: PRIVATE_IN.default, ingredient: ingredient.key, path }),
        add,
      );
    }
    for (const field of ["name", "description"] as const) {
      scanWords(
        ingredient[field],
        { in: PRIVATE_IN.words, ingredient: ingredient.key, field },
        add,
      );
    }
  }
  for (const field of ["name", "description"] as const) {
    scanWords(recipe[field], { in: PRIVATE_IN.words, ingredient: null, field }, add);
  }

  const all = [...found.values()].sort((a, b) => Number(b.isStrong) - Number(a.isStrong));
  return {
    bits: all.slice(0, MAX_PRIVATE_BITS),
    hiddenCount: Math.max(0, all.length - MAX_PRIVATE_BITS),
  };
}

function whereKey(where: PrivateWhere): string {
  if (where.in === PRIVATE_IN.flow) return `flow:${where.path}`;
  if (where.in === PRIVATE_IN.default) return `default:${where.ingredient}:${where.path}`;
  return `words:${where.ingredient ?? ""}:${where.field}`;
}

type Add = (bit: Omit<PrivateBit, "id">) => void;

function walkTree(tree: unknown, whereOf: (path: string) => PrivateWhere, add: Add): void {
  walk(tree, (value, path) => {
    if (isInputRef(value)) return false;
    const key = path.split(".").at(-1) ?? "";
    const where = whereOf(path);

    if (isTemplate(value)) {
      for (const entityId of entitiesInFormula(value)) {
        add({
          kind: kindOfEntity(entityId),
          value: entityId,
          where,
          isFormula: true,
          isStrong: false,
        });
      }
      scanText({ text: value, where, isFormula: true, add });
      return false;
    }

    // Whom a message goes to: an address, a number, a chat ID (finding 4); an entity stays one
    if (isContactPlace(path) && (typeof value === "string" || typeof value === "number")) {
      const text = String(value);
      const kind = isThingText(text) ? kindOfEntity(text) : PRIVATE_KIND.contact;
      if (text !== "") add({ kind, value: text, where, isFormula: false, isStrong: false });
      return;
    }

    // A helper in place of a value (R36-7): `at: input_datetime.x`, `above: input_number.x`; in a
    // list of times each one on its own
    if (isEntityValueKey(key)) {
      const items = Array.isArray(value) ? value : [value];
      const ids = items
        .flatMap((item) => entityIdsAsValue({ key, value: item }))
        .filter(isPersonal);
      for (const id of ids) {
        add({ kind: kindOfEntity(id), value: id, where, isFormula: false, isStrong: false });
      }
      if (ids.length > 0) return false;
    }

    const idKind = ID_KEYS[key];
    if (idKind) {
      for (const id of idsOf(value)) {
        const kind = idKind === PRIVATE_KIND.entity ? kindOfEntity(id) : idKind;
        if (idKind === PRIVATE_KIND.entity && !ENTITY_ID.test(id) && !REGISTRY_ID.test(id)) {
          continue;
        }
        add({ kind, value: id, where, isFormula: false, isStrong: false });
      }
      return false;
    }

    const notify = ACTION_KEYS.has(key) && typeof value === "string" ? notifyKindOf(value) : null;
    if (notify) {
      add({ kind: notify, value: String(value), where, isFormula: false, isStrong: false });
      return;
    }
    if (key === "webhook_id" && typeof value === "string" && value !== "") {
      add({ kind: PRIVATE_KIND.webhook, value, where, isFormula: false, isStrong: false });
      return;
    }
    if (COORDINATE_KEYS.has(key) && (typeof value === "number" || isNumberText(value))) {
      add({
        kind: PRIVATE_KIND.coordinates,
        value: String(value),
        where,
        isFormula: false,
        isStrong: false,
      });
      return;
    }
    if (typeof value === "string" && value !== "" && SECRET_KEY.test(key)) {
      add({ kind: PRIVATE_KIND.secret, value, where, isFormula: false, isStrong: true });
      return;
    }
    // A block's description (HA's alias, 0.17.0 Fund 17) is words: things named inside count too
    if (key === DESCRIPTION_KEY && typeof value === "string") {
      scanWords(value, where, add);
      return;
    }
    if (typeof value === "string") {
      if (!ACTION_KEYS.has(key) && isThingText(value)) {
        add({ kind: kindOfEntity(value), value, where, isFormula: false, isStrong: false });
      }
      scanText({ text: value, where, isFormula: false, add });
    }
  });
}

/** Text in words or a value: addresses, keys in them, bearer tokens, long random runs. */
function scanText({
  text,
  where,
  isFormula,
  add,
}: {
  text: string;
  where: PrivateWhere;
  isFormula: boolean;
  add: Add;
}): void {
  let rest = text;
  for (const match of text.matchAll(URL)) {
    const address = match[0];
    rest = rest.replace(address, " ");
    const base = address.split(/[?#]/)[0] ?? address;
    add({ kind: PRIVATE_KIND.url, value: base, where, isFormula, isStrong: false });
    for (const secret of secretsInAddress(address)) {
      add({ kind: PRIVATE_KIND.secret, value: secret, where, isFormula, isStrong: true });
    }
  }
  for (const match of rest.matchAll(BEARER)) {
    add({ kind: PRIVATE_KIND.secret, value: match[1] ?? "", where, isFormula, isStrong: true });
    rest = rest.replace(match[0], " ");
  }
  for (const contact of contactsInText(rest)) {
    add({ kind: PRIVATE_KIND.contact, value: contact, where, isFormula, isStrong: false });
  }
  for (const match of rest.matchAll(RANDOM_RUN)) {
    if (looksRandom(match[0])) {
      add({ kind: PRIVATE_KIND.secret, value: match[0], where, isFormula, isStrong: true });
    }
  }
}

function scanWords(text: string, where: PrivateWhere, add: Add): void {
  if (!text) return;
  scanText({ text, where, isFormula: false, add });
  for (const match of text.matchAll(ENTITY_ID_IN_TEXT)) {
    const id = match[1] ?? "";
    if (isThingText(id)) {
      add({ kind: kindOfEntity(id), value: id, where, isFormula: false, isStrong: false });
    }
  }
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

function idsOf(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [value];
  return values.filter(
    (id): id is string =>
      typeof id === "string" && id !== "" && id !== "all" && !isTemplate(id) && isPersonal(id),
  );
}

function isPersonal(id: string): boolean {
  return !SHARED_ENTITIES.has(id);
}

function kindOfEntity(entityId: string): PrivateKind {
  if (entityId.startsWith("person.")) return PRIVATE_KIND.person;
  if (entityId.startsWith("zone.")) return PRIVATE_KIND.zone;
  return PRIVATE_KIND.entity;
}

function isNumberText(value: unknown): boolean {
  return typeof value === "string" && /^-?\d{1,3}\.\d{3,}$/.test(value.trim());
}
