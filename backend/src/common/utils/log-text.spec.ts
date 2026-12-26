import { logText } from "./log-text";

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

  it("cuts a long text to 200 characters and names a missing one", () => {
    expect(JSON.parse(logText("x".repeat(1000)))).toHaveLength(200);
    expect(logText(null)).toBe("(none)");
  });
});
