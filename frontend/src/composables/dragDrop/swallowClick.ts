/**
 * After a drag the button comes up over some row: that must not be a click on it, nor a click
 * "outside" for a menu the drop just opened (those listen on the window too, hence "immediate").
 */
export function swallowClick(): void {
  const stop = (event: Event): void => {
    event.stopImmediatePropagation();
    event.preventDefault();
  };
  window.addEventListener("click", stop, { capture: true, once: true });
  window.setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 0);
}

/**
 * A drag given up while the button is still held: letting go over the same row afterwards must not be
 * a click on it (Fund 155). Waits for that button to come up; a new press first means it came up
 * unseen.
 */
export function swallowClickOnRelease(): void {
  const done = (event: Event): void => {
    if (event.type === "pointerup" && (event as PointerEvent).button !== 0) return;
    window.removeEventListener("pointerup", done, { capture: true });
    window.removeEventListener("pointerdown", done, { capture: true });
    if (event.type === "pointerup") swallowClick();
  };
  window.addEventListener("pointerup", done, { capture: true });
  window.addEventListener("pointerdown", done, { capture: true });
}
