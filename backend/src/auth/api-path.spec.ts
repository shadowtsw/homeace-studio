import { isApiPath, isOneOfRoutes, routeKey } from "./api-path";

describe("isApiPath (Session 260 F1)", () => {
  it.each([
    "/api",
    "/api/",
    "/api/entries",
    "/API/entries",
    "/Api/events",
    "/api/AUTH/session",
    "//api/entries",
    "/api//entries",
    "/api/../api/entries",
    "/%2Fapi/entries",
    "/%61pi/entries",
    "/api%2Fentries",
    "/api;x/entries",
    "\\api\\entries",
    "/api/entries/%zz",
  ])("counts %s as the API", (path) => {
    expect(isApiPath(path)).toBe(true);
  });

  it.each(["/", "/index.html", "/assets/index-abc.js", "/apix/entries", "/x/../api", "/%zz"])(
    "leaves %s to the UI's files",
    (path) => {
      expect(isApiPath(path)).toBe(false);
    },
  );
});

describe("routeKey", () => {
  it("reads the path the way Express matches a route: case and one trailing slash ignored", () => {
    expect(routeKey("/API/Auth/Login/")).toBe("/api/auth/login");
    expect(routeKey("/api/auth/login//")).toBe("/api/auth/login/");
  });
});

describe("isOneOfRoutes", () => {
  const routes = ["auth/login", "auth/session"];

  it("finds the spellings the router sends to the route", () => {
    expect(isOneOfRoutes({ path: "/api/auth/login", routes })).toBe(true);
    expect(isOneOfRoutes({ path: "/API/AUTH/SESSION/", routes })).toBe(true);
  });

  it("finds nothing below, beside or around it", () => {
    for (const path of [
      "/api/auth/",
      "/api/auth/other",
      "/api/auth/login/x",
      "/api/auth/../entries",
      "/api/auth/session;x",
      "//api/auth/login",
      "/api/auth/%6Cogin",
    ]) {
      expect(isOneOfRoutes({ path, routes })).toBe(false);
    }
  });
});
