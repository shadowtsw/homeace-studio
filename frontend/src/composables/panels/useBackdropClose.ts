/**
 * A dialog's backdrop closes it with a click on the backdrop itself, but only when the press began
 * there too. Marking text in a field and letting go beside the dialog gives a click on the backdrop
 * (the common parent of both ends), which closed the dialog and threw the work away (0.17.0, Fund 34).
 * Escape and the close button stay as they are. A click without a press (keyboard, tests) counts.
 *
 * Use: `const backdrop = useBackdropClose(close);` and `<div v-bind="backdrop">` on the backdrop.
 */
export function useBackdropClose(close: () => void): {
  onPointerdown: (event: PointerEvent) => void;
  onClick: (event: MouseEvent) => void;
} {
  let isPressInside = false;

  return {
    onPointerdown(event) {
      isPressInside = event.target !== event.currentTarget;
    },
    onClick(event) {
      const isBegunInside = isPressInside;
      isPressInside = false;
      if (event.target === event.currentTarget && !isBegunInside) close();
    },
  };
}
