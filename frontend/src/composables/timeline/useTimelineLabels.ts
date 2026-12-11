import { onMounted, onScopeDispose, ref, type Ref } from "vue";

import type { TimelineItem, TimelinePiece } from "@/components/common/timeline/timelineTypes";

/** The anchors sit half outside the item; the label keeps this much room at each side. */
const LABEL_PADDING_PX = 20;
/** The font of the label (bold 11.5 px in the body font, see AnchorTimeline's style). */
const LABEL_FONT = "600 11.5px";

export type ShownPiece = TimelinePiece & { item: TimelineItem };

type UseTimelineLabelsOptions = {
  /** The time line, for its font. */
  root: Ref<HTMLElement | null>;
  /** The row tracks; the first one's width is measured and followed. */
  tracks: HTMLElement[];
  /** Seconds one row stands for (a day). */
  span: () => number;
};

/**
 * The label of a piece by width (dummy v80): the longest of the item's labels that fits, else a
 * shorter one, else none. Follows the track's width while the window changes.
 */
export function useTimelineLabels({ root, tracks, span }: UseTimelineLabelsOptions) {
  const trackWidth = ref(0);
  let resizer: ResizeObserver | null = null;
  let measure: CanvasRenderingContext2D | null = null;
  let fontFamily = "";

  function textWidth(text: string): number {
    if (!measure) {
      measure = document.createElement("canvas").getContext("2d");
      fontFamily = root.value ? getComputedStyle(root.value).fontFamily : "sans-serif";
    }
    if (!measure) return text.length * 7;
    measure.font = `${LABEL_FONT} ${fontFamily}`;
    return measure.measureText(text).width;
  }

  function labelOf(piece: ShownPiece): string {
    const room = ((piece.to - piece.from) / span()) * trackWidth.value - LABEL_PADDING_PX;
    if (trackWidth.value === 0) return piece.item.labels[0] ?? "";
    return piece.item.labels.find((label) => textWidth(label) <= room) ?? "";
  }

  onMounted(() => {
    const first = tracks[0];
    if (!first) return;
    trackWidth.value = first.getBoundingClientRect().width;
    resizer = new ResizeObserver(() => {
      trackWidth.value = first.getBoundingClientRect().width;
    });
    resizer.observe(first);
  });

  onScopeDispose(() => {
    resizer?.disconnect();
  });

  return { trackWidth, labelOf };
}
