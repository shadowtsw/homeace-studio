import { isHomeNetworkHost, plainHttpWarning } from "./plain-http-warning";

describe("isHomeNetworkHost", () => {
  it.each([
    "192.168.1.20",
    "10.0.0.5",
    "172.16.0.1",
    "172.31.255.255",
    "127.0.0.1",
    "169.254.10.1",
    "100.101.102.103",
    "[::1]",
    "[fd12:3456::1]",
    "[fe80::1]",
    "localhost",
    "nas",
    "homeace.local",
    "homeace.lan",
    "homeace.home.arpa",
    "HOMEACE.FRITZ.BOX.home",
  ])("counts %s as home", (host) => {
    expect(isHomeNetworkHost(host)).toBe(true);
  });

  it.each([
    "homeace.example.com",
    "8.8.8.8",
    "172.32.0.1",
    "192.169.0.1",
    "100.128.0.1",
    "[2001:db8::1]",
    "local.example.com",
  ])("counts %s as outside", (host) => {
    expect(isHomeNetworkHost(host)).toBe(false);
  });
});

describe("plainHttpWarning", () => {
  it("warns for plain http outside the home network, naming the address", () => {
    expect(plainHttpWarning("http://homeace.example.com/")).toContain(
      "plain http with an address outside the home network (homeace.example.com)",
    );
  });

  it("says nothing for https or for an address at home", () => {
    expect(plainHttpWarning("https://homeace.example.com/")).toBeNull();
    expect(plainHttpWarning("http://192.168.1.20:8099/")).toBeNull();
    expect(plainHttpWarning("http://nas:8099/")).toBeNull();
  });
});
