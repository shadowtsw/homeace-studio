/**
 * A copy of plain data, e.g. a config from HA. Vue wraps such data in proxies, which
 * `structuredClone` refuses with an error; JSON copies both.
 *
 * @example plainCopy(reactive({ delay: { minutes: 5 } })) // { delay: { minutes: 5 } }
 */
export function plainCopy<T>(value: T): T {
  if (value === undefined) return value;

  return JSON.parse(JSON.stringify(value)) as T;
}
