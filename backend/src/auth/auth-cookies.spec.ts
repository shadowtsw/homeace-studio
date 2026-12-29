import { sessionCookieName } from "./auth-cookies";

describe("sessionCookieName", () => {
  const nameAt = (clientId: string) => sessionCookieName({ clientId });

  it("stays the same for one address, so a restart of the container keeps the name", () => {
    expect(nameAt("http://nas:8099/")).toBe(nameAt("http://nas:8099/"));
    expect(nameAt("http://nas:8099/")).toMatch(/^homeace_session_[A-Za-z0-9_-]{16}$/);
  });

  it.each([
    { what: "another port", other: "http://nas:8199/" },
    { what: "https", other: "https://nas:8099/" },
    { what: "a folder below the same host", other: "http://nas:8099/test/" },
  ])("has a name of its own for $what (D17)", ({ other }) => {
    expect(nameAt(other)).not.toBe(nameAt("http://nas:8099/"));
  });

  it("says nothing about the address", () => {
    expect(nameAt("http://nas:8099/")).not.toMatch(/nas|8099/);
  });
});
