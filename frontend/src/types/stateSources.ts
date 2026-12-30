/** Whose state or attribute a value is, for HA's words and the suggestions of a value window. */

/** Whose state a value is. */
export type StateSource = {
  entityIds: string[];
  /** The kinds of entities it can be, where none are named (a whole area). */
  domains?: string[];
  /**
   * Where to look for things not known by ID, one list each like an entity's: an empty ingredient
   * of a blueprint, by its selector (`["binary_sensor.moisture", "binary_sensor"]`).
   */
  places?: string[][];
  /**
   * Nobody knows all the states it can have: an ingredient that takes any kind of thing, or
   * selections that each have their own (0.17.0, Fund 43).
   */
  isOpen?: boolean;
  /**
   * Only the default of a blueprint's ingredient names the thing: whoever fills it in may take
   * another one, so what this one can be is no limit.
   */
  isDefault?: boolean;
  /** Nobody checks the value: an own script takes any. */
  isUnchecked?: boolean;
  /** It is the value of this attribute, not the state. */
  attribute?: string;
};

/** Whose attribute a value is. */
export type AttributeSource = {
  entityIds: string[];
  /** Where to look for things not known by ID, as in `StateSource`. */
  places?: string[][];
  /** Attributes HA does not offer there. */
  hidden: string[];
};
