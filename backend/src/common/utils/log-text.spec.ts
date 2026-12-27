import { logError, logText, stackFrames } from "./log-text";

/** Characters a log view may break a line at although JSON leaves them raw. */
const NEXT_LINE = String.fromCharCode(0x85);
const CONTROL_SEQUENCE = String.fromCharCode(0x9b);
const LINE_SEPARATOR = String.fromCharCode(0x2028);
const PARAGRAPH_SEPARATOR = String.fromCharCode(0x2029);

describe("logText (a name of the user on one log line)", () => {
  it("quotes the text and keeps a line break or a quote inside the quotes", () => {
    const lineBreak = String.fromCharCode(10);
    const carriageReturn = String.fromCharCode(13);

    expect(logText("Flur aus")).toBe('"Flur aus"');
    const logged = logText(`Flur${carriageReturn}${lineBreak}aus "neu"`);
    expect(logged.includes(lineBreak)).toBe(false);
    expect(logged.includes(carriageReturn)).toBe(false);
    expect(JSON.parse(logged)).toBe(`Flur${carriageReturn}${lineBreak}aus "neu"`);
  });

  it("masks C1 control characters and the line and paragraph separators, still valid JSON", () => {
    const name = `A${NEXT_LINE}B${CONTROL_SEQUENCE}C${LINE_SEPARATOR}D${PARAGRAPH_SEPARATOR}E`;
    const logged = logText(name);

    for (const raw of [NEXT_LINE, CONTROL_SEQUENCE, LINE_SEPARATOR, PARAGRAPH_SEPARATOR]) {
      expect(logged.includes(raw)).toBe(false);
    }
    expect(logged).toContain("u0085");
    expect(logged).toContain("u2028");
    expect(JSON.parse(logged)).toBe(name);
  });

  it("keeps umlauts and other letters as they are", () => {
    expect(logText("Büro – Küche")).toBe('"Büro – Küche"');
  });

  it("cuts a long text to 200 characters and names a missing one", () => {
    expect(JSON.parse(logText("x".repeat(1000)))).toHaveLength(200);
    expect(logText(null)).toBe("(none)");
  });
});

describe("logError (an error text of HA on one log line)", () => {
  it("quotes the error with its name and masks a line break HA sent back", () => {
    const lineBreak = String.fromCharCode(10);
    const logged = logError(new Error(`Flur${lineBreak}aus${LINE_SEPARATOR}x`));

    expect(logged.includes(lineBreak)).toBe(false);
    expect(logged.includes(LINE_SEPARATOR)).toBe(false);
    expect(JSON.parse(logged)).toBe(`Error: Flur${lineBreak}aus${LINE_SEPARATOR}x`);
  });

  it("gives the stack's code places without the message line, nothing for a plain value", () => {
    const lineBreak = String.fromCharCode(10);
    const frames = stackFrames(new Error(`Flur${lineBreak}  at forged (line)`));

    expect(frames).toBeDefined();
    expect(frames).not.toContain("Flur");
    expect(frames).not.toContain("forged");
    expect(frames?.split(lineBreak).every((line) => line.trimStart().startsWith("at "))).toBe(true);
    expect(stackFrames("HA is gone")).toBeUndefined();
  });

  it("takes anything thrown and keeps up to 1000 characters", () => {
    expect(logError("HA is gone")).toBe('"HA is gone"');
    expect(JSON.parse(logError(new Error("y".repeat(5000))))).toHaveLength(1000);
  });
});
