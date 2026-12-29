/** One field of a card with "Speichern", as the user sees it, as it was, and as HA has it now. */
export type OvertakenField<T> = {
  typed: T;
  /** What the form was filled from. */
  was: T;
  now: T;
};

/**
 * Whether saving this field would overwrite something newer in HA: the user edited it, and HA has
 * something else there by now than when they started, but not what they typed anyway (Fund 144).
 */
export const isOvertaken = <T>({ typed, was, now }: OvertakenField<T>): boolean =>
  typed !== was && now !== was && now !== typed;
