import { shortId } from "./short-id";

describe("shortId", () => {
  it("shows the first eight characters and never the whole ID", () => {
    expect(shortId("0123456789abcdef0123456789abcdef")).toBe('"01234567…"');
  });

  it("keeps a line break inside the quotes", () => {
    expect(shortId("ab\ncd")).not.toContain("\n");
  });
});
