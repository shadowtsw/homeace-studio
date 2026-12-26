// Small steps the clip scripts share before filming starts.

import { click, evaluate, sleep } from "../devtools.mjs";

/** Closes the toasts that are showing (they would cover the first seconds of a clip). */
export async function closeToasts(page) {
  await evaluate(
    page,
    `document.querySelectorAll(".toast-host__close").forEach((button) => button.click())`,
  );
  await sleep(300);
}

/** Opens a folder path in the tree, e.g. ["House", "Terrace"]. */
export async function openFolder(page, path) {
  for (const name of path) await click(page, ".category-tree-node", name);
}

/** Puts the cursor into a field (a drawn click does not focus); `selectAll` for a new text. */
export async function focusField(page, selector, { selectAll = false } = {}) {
  await evaluate(
    page,
    `(() => {
      const field = document.querySelector(${JSON.stringify(selector)});
      field.focus();
      if (${selectAll}) field.select();
      else field.setSelectionRange?.(field.value.length, field.value.length);
    })()`,
  );
}

/** Pastes a text into the focused field in one go, like Ctrl+V. */
export function paste(page, text) {
  return page.send("Input.insertText", { text });
}
