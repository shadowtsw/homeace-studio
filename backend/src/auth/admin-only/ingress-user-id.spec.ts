import { ingressUserId } from "./ingress-user-id";

const NAME = "X-Remote-User-Id";

describe("ingressUserId", () => {
  it("reads the ID the Supervisor names", () => {
    const rawHeaders = ["Host", "homeace", NAME, " abc ", "X-Remote-User-Name", "anna"];

    expect(ingressUserId({ rawHeaders })).toBe("abc");
  });

  it.each([
    ["no header", ["Host", "homeace"]],
    ["an empty header", [NAME, ""]],
    ["a blank header", [NAME, "  "]],
    ["the header twice", [NAME, "abc", NAME, "abc"]],
    ["the header twice in two spellings", [NAME, "abc", "x-remote-user-id", "def"]],
    ["another spelling only", ["x-remote-user-id", "abc"]],
    ["the name as another header's value", ["X-Other", NAME, "X-Next", "abc"]],
  ])("names nobody with %s", (_name, rawHeaders) => {
    expect(ingressUserId({ rawHeaders })).toBeNull();
  });
});
