import { onBeforeUnmount, onMounted, ref, type Ref } from "vue";

/** The browser marks a drag that carries files with this type. */
const FILES_TYPE = "Files";

function carriesFiles(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes(FILES_TYPE);
}

/**
 * A file dragged in from the computer is somewhere over the window (0.17.0, Leitstand 11.12.: a
 * file drop area lights up like every drop area from the start, which for the browser is the moment
 * the file enters the window). Text or a link dragged inside the page never counts.
 *
 * @returns True from the file entering the window until it leaves it, is dropped or the drag ends.
 */
export function useFileDragNearby(): Ref<boolean> {
  const isNear = ref(false);
  // dragenter and dragleave fire for every element on the way: count them, like the browser nests
  let depth = 0;

  function onEnter(event: DragEvent): void {
    if (!carriesFiles(event)) return;
    depth += 1;
    isNear.value = true;
  }

  function onLeave(event: DragEvent): void {
    if (!carriesFiles(event)) return;
    depth = Math.max(0, depth - 1);
    if (depth === 0) isNear.value = false;
  }

  function onEnd(): void {
    depth = 0;
    isNear.value = false;
  }

  const LISTENERS = [
    ["dragenter", onEnter],
    ["dragleave", onLeave],
    ["drop", onEnd],
    ["dragend", onEnd],
  ] as const;

  onMounted(() => {
    for (const [type, handler] of LISTENERS) {
      window.addEventListener(type, handler as EventListener, { capture: true });
    }
  });
  onBeforeUnmount(() => {
    for (const [type, handler] of LISTENERS) {
      window.removeEventListener(type, handler as EventListener, { capture: true });
    }
  });

  return isNear;
}
