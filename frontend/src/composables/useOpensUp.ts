import { ref, type Ref } from "vue";

/**
 * Near the bottom of a window or a scrolling area a list below a field would be cut off or make the
 * area scroll; it opens upwards then. `place(needed)` decides it right before opening: upwards when
 * there is less than `needed` px below the field (inside its scrolling area) and more room above.
 */
export function useOpensUp(root: Readonly<Ref<HTMLElement | null>>) {
  const opensUp = ref(false);

  function place(needed: number): void {
    const element = root.value;
    if (!element) return;

    const field = element.getBoundingClientRect();
    const area = scrollingArea(element)?.getBoundingClientRect();
    const below =
      (area ? Math.min(area.bottom, window.innerHeight) : window.innerHeight) - field.bottom;
    const above = field.top - (area ? Math.max(area.top, 0) : 0);
    opensUp.value = below < needed && above > below;
  }

  return { opensUp, place };
}

function scrollingArea(element: HTMLElement): HTMLElement | null {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if (overflow === "auto" || overflow === "scroll") return node;
  }
  return null;
}
