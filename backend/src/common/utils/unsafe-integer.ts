/**
 * Whether a config holds a whole number JavaScript cannot keep exactly (beyond 2^53, e.g. a long
 * ID without quotes). It was already rounded when the JSON was read, so writing the config back
 * would change the number in HA. Reading it again does not help; only HA's file has the exact one.
 *
 * @example hasUnsafeInteger({ data: { id: 123456789012345678 } }) // true
 * @example hasUnsafeInteger({ data: { id: "123456789012345678" } }) // false
 */
export function hasUnsafeInteger(value: unknown): boolean {
  if (typeof value === "number") return Number.isInteger(value) && !Number.isSafeInteger(value);
  if (Array.isArray(value)) return value.some(hasUnsafeInteger);
  if (value !== null && typeof value === "object") {
    return Object.values(value).some(hasUnsafeInteger);
  }

  return false;
}
