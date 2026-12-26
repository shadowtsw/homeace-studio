// Clicks through a flow the way a user does (ui-check.mjs): every value opened and applied untouched, every block moved,
// switched off, duplicated and deleted, every kind of block added. Each edit is discarded, so HA sees none of them.
// A grey line is right when its reason stands below it and a click on it changes nothing.

/**
 * Runs inside the page with the flow open; it is sent there as text, so it uses nothing from outside itself.
 *
 * @param isAddingTypes - Also adds every kind of block the picker offers; takes about a minute.
 * @returns `{ clicks, problems }`.
 */
export async function clickThroughFlow({ isAddingTypes }) {
  /** The page is ready once nothing changed in it for this many tasks in a row. */
  const QUIET_TASKS = 2;
  /** The entries of a block's menu, by their icon: the texts depend on the language. */
  const MENU_ICONS = [
    "mdi-arrow-up",
    "mdi-arrow-down",
    "mdi-pause-circle-outline",
    "mdi-play-circle-outline",
    "mdi-content-copy",
    "mdi-delete-outline",
  ];
  const problems = [];
  let clicks = 0;

  // A task of its own channel: a timer would cost 4 ms every time
  const channel = new MessageChannel();
  const waiting = [];
  channel.port1.onmessage = () => waiting.shift()();
  const nextTask = () =>
    new Promise((done) => {
      waiting.push(done);
      channel.port2.postMessage(null);
    });
  let changes = 0;
  const everything = { subtree: true, childList: true, attributes: true, characterData: true };
  const observer = new MutationObserver(() => changes++);
  observer.observe(document.documentElement, everything);

  const all = (selector, root = document) => [...root.querySelectorAll(selector)];
  const values = () => all(".flow-block-chip--editable");
  const blocks = () => all(".flow-block");
  const popover = () => document.querySelector(".chip-editor");
  const popoverItems = () => all(".chip-editor .choice-list__item");
  /** Shown as long as something is unsaved. */
  const saveBar = () => document.querySelector("#entry-detail-footer .save-footer");

  /** Vue redraws before the next task; a page that keeps changing is waited for. */
  async function settle() {
    let quiet = 0;
    while (quiet < QUIET_TASKS) {
      const changesBefore = changes;
      await nextTask();
      quiet = changes === changesBefore ? quiet + 1 : 0;
    }
  }

  async function press(element) {
    clicks++;
    element.click();
    await settle();
  }

  /** Presses a line of the menu or picker: one that can act must change the flow, a grey one must not. */
  async function pressLine(line, { name, problem }) {
    const isLocked = line.disabled;
    const hasReason = Boolean(line.querySelector("small")?.textContent.trim());
    await press(line);

    if (!isLocked && !saveBar()) problems.push(problem);
    if (isLocked && !hasReason) problems.push(`${name} is grey without a reason`);
    if (isLocked && saveBar()) problems.push(`${name} is grey, but a click changed the flow`);
  }

  async function closePopover() {
    const closeButton = popover()?.querySelector(".popover-close");
    if (closeButton) await press(closeButton);
  }

  async function discard() {
    await closePopover();
    const discardButton = saveBar()?.querySelector(".btn:not(.btn--primary)");
    if (discardButton) await press(discardButton);
  }

  async function applyValuesUntouched() {
    for (let index = 0; index < values().length; index++) {
      const text = values()[index].textContent.trim();
      await press(values()[index]);
      const applyButton = popover()?.querySelector(".chip-editor__buttons .btn--primary");

      if (!popover()) problems.push(`"${text}" opens no editor`);
      else if (applyButton) await press(applyButton);
      if (saveBar()) problems.push(`"${text}" was applied untouched, but changed`);
      await discard();
    }
  }

  async function useBlockMenus() {
    for (const id of blocks().map((block) => block.dataset.blockId)) {
      for (const icon of MENU_ICONS) await useBlockMenu({ id, icon });
    }
  }

  async function useBlockMenu({ id, icon }) {
    const block = blocks().find((candidate) => candidate.dataset.blockId === id);
    const title = block.querySelector(".flow-block__title").textContent.trim();
    await press(block.querySelector(":scope > .flow-block__head .flow-block__menu"));
    const entry = popoverItems().find((item) => item.querySelector(`.${icon}`));

    // Moving needs a neighbour, and a block is either on or off
    if (entry) {
      const name = `${icon} of "${title}" (${id})`;
      await pressLine(entry, { name, problem: `${name} does nothing` });
    }
    await discard();
  }

  async function addEveryType() {
    for (let index = 0; index < all(".flow-view__section").length; index++) {
      const openPicker = () =>
        press(all(".add-block-button", all(".flow-view__section")[index]).at(-1));
      await openPicker();
      const names = popoverItems().map((item) => item.textContent.trim());
      await closePopover();

      for (const [position, name] of names.entries()) {
        await openPicker();
        const line = popoverItems()[position];
        await pressLine(line, { name: `"${name}"`, problem: `"${name}" cannot be added` });
        await discard();
      }
    }
  }

  await applyValuesUntouched();
  await useBlockMenus();
  if (isAddingTypes) await addEveryType();
  observer.disconnect();

  return { clicks, problems };
}
