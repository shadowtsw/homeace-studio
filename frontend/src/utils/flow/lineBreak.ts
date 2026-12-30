const LINE_BREAK = /[\r\n]/;

/** Whether a value is a text over several lines: a one-line field would drop its line breaks. */
export function hasLineBreak(value: unknown): boolean {
  return typeof value === "string" && LINE_BREAK.test(value);
}
