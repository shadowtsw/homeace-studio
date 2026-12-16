// Copied from core/blueprints/recipe/share.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { blueprintTree, type Recipe } from "./recipe";
import { writeYaml } from "./yamlWriter";

/**
 * Sharing an own blueprint (0.17): the text that goes out is the plain HA blueprint HomeAce writes
 * from the saved recipe, the same writer that hands HA its files. No HomeAce marks, no versions, no
 * folder; whoever gets it needs no HomeAce. It must pass the check of "Blueprint holen" again (the
 * round trip, tested in the backend and asked again by the page before anything goes out).
 */
export function sharedText(recipe: Recipe): string {
  return writeYaml(blueprintTree(recipe));
}

const FILE_NAME = /^[a-z0-9][a-z0-9_.-]{0,100}\.yaml$/i;
const FALLBACK_FILE_NAME = "blueprint.yaml";

/** The file's name without its folder: `homeace/evening_light.yaml` → `evening_light.yaml`. */
export function sharedFileName(path: string): string {
  const name = path.split("/").at(-1) ?? "";
  return FILE_NAME.test(name) ? name : FALLBACK_FILE_NAME;
}
