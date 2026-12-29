import { HA_TOKEN_FILE_MAX_BYTES, readHaToken } from "./ha-token-file";

const TOKEN = "eyJhbGciOiJIUzI1NiJ9.eyJpc3MiOiJhYmMifQ.c2lnbmF0dXJl";

describe("readHaToken", () => {
  const fromFile = (text: string, size = text.length) => ({
    fileSize: jest.fn(() => size),
    readText: jest.fn(() => text),
  });

  it("takes HA_TOKEN when no file is set", () => {
    expect(readHaToken({ token: ` ${TOKEN} `, tokenFile: undefined })).toBe(TOKEN);
  });

  it("gives undefined when neither is set (inside HA, the demo)", () => {
    expect(readHaToken({ token: undefined, tokenFile: " " })).toBeUndefined();
    expect(readHaToken({ token: "", tokenFile: undefined })).toBeUndefined();
  });

  it("reads the token from the file, without the line break at its end", () => {
    const file = fromFile(`${TOKEN}\n`);

    expect(readHaToken({ token: undefined, tokenFile: "/run/secrets/ha_token", ...file })).toBe(
      TOKEN,
    );
    expect(file.readText).toHaveBeenCalledWith("/run/secrets/ha_token");
  });

  it("refuses both at once: which one counts would be a guess", () => {
    expect(() => readHaToken({ token: TOKEN, tokenFile: "/run/secrets/ha_token" })).toThrow(
      "Set HA_TOKEN or HA_TOKEN_FILE, not both",
    );
  });

  it("refuses a file that cannot be read, naming the file", () => {
    const fileSize = jest.fn(() => {
      throw new Error("ENOENT");
    });

    expect(() => readHaToken({ token: undefined, tokenFile: "/nope", fileSize })).toThrow(
      "HA_TOKEN_FILE: cannot read /nope",
    );
  });

  it("says the same for a file of another user: its size is known, its text is not", () => {
    const file = {
      ...fromFile(TOKEN),
      readText: jest.fn(() => {
        throw new Error("EACCES");
      }),
    };

    expect(() => readHaToken({ token: undefined, tokenFile: "/mine", ...file })).toThrow(
      "HA_TOKEN_FILE: cannot read /mine",
    );
  });

  it("refuses a file larger than a token before reading it", () => {
    const file = fromFile(TOKEN, HA_TOKEN_FILE_MAX_BYTES + 1);

    expect(() => readHaToken({ token: undefined, tokenFile: "/big", ...file })).toThrow(
      "larger than a token",
    );
    expect(file.readText).not.toHaveBeenCalled();
  });

  it.each([
    ["empty", ""],
    ["two lines", `${TOKEN}\nsecond`],
    ["a space inside", "abc def"],
    ["a compose line", `HA_TOKEN=${TOKEN} # mine`],
  ])("refuses a file with %s, never showing what is in it", (_name, text) => {
    const run = () => readHaToken({ token: undefined, tokenFile: "/t", ...fromFile(text) });

    expect(run).toThrow("HA_TOKEN_FILE: /t must hold only the token, on one line");
    expect(run).not.toThrow(TOKEN);
  });
});
