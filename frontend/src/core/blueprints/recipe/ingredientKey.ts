// Copied from core/blueprints/recipe/ingredientKey.ts by scripts/sync-core.mjs. Edit it there and run the script.
/**
 * A key from a name, for ingredients: "Bewegungsmelder Flur" → "bewegungsmelder_flur". Umlauts and ß
 * become ae, oe, ue, ss; everything else that is no letter or digit becomes "_" (one per run); the
 * key is cut at 60 characters; an empty result is "input"; one that would start with a digit gets
 * "input_" in front. A key that is taken gets "_2", "_3" … behind it.
 *
 * @param taken - The keys already in use.
 */
export function keyFromName(name: string, taken: Iterable<string>): string {
  const base =
    name
      .toLowerCase()
      .replace(/ä/g, "ae")
      .replace(/ö/g, "oe")
      .replace(/ü/g, "ue")
      .replace(/ß/g, "ss")
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 60) || "input";
  const start = /^[a-z_]/.test(base) ? base : `input_${base}`;
  const used = new Set(taken);
  if (!used.has(start)) return start;
  let number = 2;
  while (used.has(`${start}_${number}`)) number += 1;
  return `${start}_${number}`;
}
