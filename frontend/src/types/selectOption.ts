/** One choice of `SelectField`. */
export type SelectOption<V> = {
  value: V;
  label: string;
  /** Beside the label in the list, e.g. the value an attribute has right now. */
  hint?: string;
  /** Fainter: there is nothing right now. */
  isHintFaint?: boolean;
};
