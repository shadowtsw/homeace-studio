import { authConfigFromEnv, resolveAuthConfig } from "./auth-config";

const HA_URL = "http://192.168.1.10:8123";

describe("resolveAuthConfig", () => {
  it("is null without HOMEACE_URL: no login, nothing changes", () => {
    expect(
      resolveAuthConfig({ homeaceUrl: undefined, haPublicUrl: undefined, haUrl: HA_URL }),
    ).toBeNull();
    expect(
      resolveAuthConfig({ homeaceUrl: "  ", haPublicUrl: undefined, haUrl: HA_URL }),
    ).toBeNull();
  });

  it("builds client ID and callback below HomeAce's own address", () => {
    const config = resolveAuthConfig({
      homeaceUrl: "http://192.168.1.20:8099",
      haPublicUrl: undefined,
      haUrl: HA_URL,
    });

    expect(config).toEqual({
      clientId: "http://192.168.1.20:8099/",
      redirectUri: "http://192.168.1.20:8099/api/auth/callback",
      haPublicUrl: HA_URL,
      haUrl: HA_URL,
      isSecure: false,
    });
  });

  it("keeps a reverse proxy's folder and marks https as secure", () => {
    const config = resolveAuthConfig({
      homeaceUrl: "https://home.example.org/homeace//",
      haPublicUrl: "https://ha.example.org/",
      haUrl: HA_URL,
    });

    expect(config?.clientId).toBe("https://home.example.org/homeace/");
    expect(config?.redirectUri).toBe("https://home.example.org/homeace/api/auth/callback");
    expect(config?.haPublicUrl).toBe("https://ha.example.org");
    expect(config?.isSecure).toBe(true);
  });

  it.each([
    ["no address", "homeace"],
    ["another scheme", "ftp://nas:8099"],
    ["a script", "javascript:alert(1)"],
    ["a user", "http://me:secret@nas:8099"],
    ["a query", "http://nas:8099/?next=http://evil.example"],
    ["a fragment", "http://nas:8099/#x"],
  ])("stops the start for HOMEACE_URL with %s", (_case, homeaceUrl) => {
    expect(() => resolveAuthConfig({ homeaceUrl, haPublicUrl: undefined, haUrl: HA_URL })).toThrow(
      "HOMEACE_URL",
    );
  });

  it("checks HA_PUBLIC_URL just as strictly", () => {
    expect(() =>
      resolveAuthConfig({
        homeaceUrl: "http://nas:8099",
        haPublicUrl: "http://ha:8123/?x=1",
        haUrl: HA_URL,
      }),
    ).toThrow("HA_PUBLIC_URL");
  });

  it("needs HA_URL", () => {
    expect(() =>
      resolveAuthConfig({
        homeaceUrl: "http://nas:8099",
        haPublicUrl: undefined,
        haUrl: undefined,
      }),
    ).toThrow("HA_URL");
  });
});

describe("authConfigFromEnv", () => {
  const env = (values: Record<string, string>) => (name: string) => values[name];
  const container = { HOMEACE_URL: "http://nas:8099", HA_URL, HA_TOKEN: "t" };

  it("turns the login on in HomeAce's own container", () => {
    expect(authConfigFromEnv(env(container))?.clientId).toBe("http://nas:8099/");
  });

  it("never turns it on inside HA, even with HOMEACE_URL: the app stays as it is", () => {
    expect(authConfigFromEnv(env({ ...container, SUPERVISOR_TOKEN: "supervisor" }))).toBeNull();
  });

  it("never turns it on in the demo", () => {
    expect(authConfigFromEnv(env({ ...container, HOMEACE_DEMO: "true" }))).toBeNull();
  });
});
