import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guard for the loading indicators (decision 28.11.2026, docs/decisions.md "Lade-Anzeigen"): a main
 * button (submit or primary) that is locked while waiting must also say so with :aria-busy, which
 * shows the spinner (styles/busy.css). Cancel and back buttons are only locked and stay out; a main
 * button that only goes to the next step says so with a plain aria-busy="false".
 */
const COMPONENTS = join(__dirname, "..", "..", "components");
const WAITING = /:disabled="[^"]*\b(isBusy|isSaving|isTaking)\b/;
const MAIN_BUTTON = /type="submit"|btn--primary/;

function vueFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
    const path = join(dir, item.name);
    if (item.isDirectory()) return vueFiles(path);
    return item.name.endsWith(".vue") ? [path] : [];
  });
}

/** Opening <button …> tags, over several lines. */
function buttonTags(source: string): string[] {
  return source.match(/<button\b[^>]*>/g) ?? [];
}

describe("buttons that wait show it", () => {
  it("every main button locked while waiting has :aria-busy", () => {
    const missing = vueFiles(COMPONENTS).flatMap((file) =>
      buttonTags(readFileSync(file, "utf8"))
        .filter((tag) => WAITING.test(tag) && MAIN_BUTTON.test(tag) && !/aria-busy=/.test(tag))
        .map((tag) => `${relative(COMPONENTS, file)}: ${tag.replace(/\s+/g, " ")}`),
    );

    expect(missing).toEqual([]);
  });
});
