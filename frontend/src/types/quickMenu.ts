/**
 * One line of a quick menu (`components/common/QuickMenu.vue`); a note explains why something is
 * not offered.
 */
export type QuickMenuItem = {
  id: string;
  label: string;
  sub?: string;
  icon?: string;
  /** Indentation for nested targets (a branch inside "Dann"). */
  depth?: number;
  isNote?: boolean;
  /** A heading above this line: a new group starts here. */
  heading?: string;
  /** Shown but not possible now; `sub` says why. */
  isDisabled?: boolean;
  /** Deletes something: in the error color. */
  isDanger?: boolean;
};
