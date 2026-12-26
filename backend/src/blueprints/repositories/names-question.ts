/**
 * The formula that asks HA which names it knows (0.17.3, Fund 101): one `x is defined` per name,
 * true for HA's own names and the variables given. It reads no state, so the answer is the same
 * whatever the home is doing. The demo's fake HA answers it too (`demoNamesAnswer`).
 */

/** Starts the answer, so HA keeps it a text ("10" would come back as a number). */
const MARK = "n:";
/** A name as Jinja reads one; nothing else goes into the formula asked. */
const JINJA_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const QUESTION = /^\{\{ 'n:' ~ \(\[(.*)\] \| map\('int'\) \| join\(''\)\) \}\}$/;

/** Only names Jinja can read are asked; others are never unknown. */
export const askableNames = (names: readonly string[]): string[] =>
  names.filter((name) => JINJA_NAME.test(name));

/** The formula for these names (`askableNames` only). */
export function namesQuestion(names: readonly string[]): string {
  const tests = names.map((name) => `(${name} is defined)`).join(", ");
  return `{{ '${MARK}' ~ ([${tests}] | map('int') | join('')) }}`;
}

/**
 * The names HA does not know, from its answer to `namesQuestion(names)`.
 *
 * @throws Error when the answer is something else.
 */
export function unknownOfAnswer(names: readonly string[], result: unknown): string[] {
  const text = typeof result === "string" ? result : "";
  const known = text.slice(MARK.length);
  if (!text.startsWith(MARK) || !new RegExp(`^[01]{${names.length}}$`).test(known)) {
    throw new Error(`Home Assistant did not say which names it knows: "${text.slice(0, 80)}"`);
  }
  return names.filter((_, index) => known[index] === "0");
}

/** The demo's answer: it knows the variables given, nothing else. Null for any other formula. */
export function demoNamesAnswer(template: string, variables: unknown): string | null {
  const asked = QUESTION.exec(template)?.[1];
  if (asked === undefined) return null;
  const given = typeof variables === "object" && variables !== null ? variables : {};
  const names = [...asked.matchAll(/\(([A-Za-z_][A-Za-z0-9_]*) is defined\)/g)].map((m) => m[1]);
  return MARK + names.map((name) => (Object.hasOwn(given, name) ? "1" : "0")).join("");
}
