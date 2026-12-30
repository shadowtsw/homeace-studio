// Copied from core/blueprints/recipe/privateBit.ts by scripts/sync-core.mjs. Edit it there and run the script.
/** One personal thing in an own blueprint (`privateBits.ts`): what it is and where it sits. */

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

/** Where a bit sits: in the flow, in what an ingredient brings along, or in words. */
export const PRIVATE_IN = {
  flow: "flow",
  default: "default",
  option: "option",
  words: "words",
  section: "section",
  author: "author",
} as const;
export type PrivateIn = (typeof PRIVATE_IN)[keyof typeof PRIVATE_IN];

/** The words of a blueprint, an ingredient or a section that are looked through. */
export type PrivateWords = "name" | "description";

export type PrivateWhere =
  /** `path` dotted in the recipe's flow ("actions.0.data.url"). */
  | { in: typeof PRIVATE_IN.flow; path: string }
  /** `path` dotted inside the default of the ingredient `ingredient` ("" for the whole default). */
  | { in: typeof PRIVATE_IN.default; ingredient: string; path: string }
  /** An option of the ingredient's selection: its value or its label. */
  | { in: typeof PRIVATE_IN.option; ingredient: string }
  /** The blueprint's name or description (`ingredient` null), or an ingredient's name or words. */
  | { in: typeof PRIVATE_IN.words; ingredient: string | null; field: PrivateWords }
  | { in: typeof PRIVATE_IN.section; section: string; field: PrivateWords }
  | { in: typeof PRIVATE_IN.author };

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
