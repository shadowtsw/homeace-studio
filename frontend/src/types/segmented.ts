/** One choice of a segmented control (`components/common/SegmentedControl.vue`). */
export type SegmentedOption<V> = {
  value: V;
  label: string;
  /** An mdi icon in front of the label. */
  icon?: string;
  /** A number after the label, e.g. how many entries the choice shows. */
  count?: number;
  /** Extra class on the item, e.g. to colour its number. */
  class?: string;
  title?: string;
  isDisabled?: boolean;
};
