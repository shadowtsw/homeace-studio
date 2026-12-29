import "reflect-metadata";

import { RequestMethod } from "@nestjs/common";
import { METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants";
import { readdirSync } from "node:fs";
import { join } from "node:path";

import { HANDED_ON_KEY, type HandedOnRule } from "./handed-on.decorator";
import { SAVE_PLACE_KEY } from "./save-place.decorator";

type Route = { key: string; isSavePlace: boolean; handedOn: HandedOnRule | undefined };

const SRC = join(__dirname, "..", "..");

function controllerFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "core" ? [] : controllerFiles(path);
    return entry.name.endsWith(".controller.ts") ? [path] : [];
  });
}

const part = (path: unknown): string =>
  typeof path === "string" ? path.replace(/^\/+|\/+$/g, "") : "";

/** The routes of one exported value, when it is a controller class. */
function routesOf(controller: unknown): Route[] {
  if (typeof controller !== "function") return [];
  const base: unknown = Reflect.getMetadata(PATH_METADATA, controller);
  if (base === undefined) return [];
  const proto = controller.prototype as Record<string, unknown>;
  return Object.getOwnPropertyNames(proto).flatMap((name) => {
    const handler = proto[name];
    if (typeof handler !== "function" || name === "constructor") return [];
    const method = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;
    if (method === undefined) return [];
    const path = [part(base), part(Reflect.getMetadata(PATH_METADATA, handler))]
      .filter((piece) => piece !== "")
      .join("/");
    return [
      {
        key: `${RequestMethod[method]} ${path}`,
        isSavePlace: Reflect.getMetadata(SAVE_PLACE_KEY, handler) === true,
        handedOn: Reflect.getMetadata(HANDED_ON_KEY, handler) as HandedOnRule | undefined,
      },
    ];
  });
}

/** Every route of every controller file, read from what the decorators left on the classes. */
function allRoutes(): Route[] {
  return controllerFiles(SRC).flatMap((file) =>
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Object.values(require(file) as Record<string, unknown>).flatMap(routesOf),
  );
}

/**
 * Every write route with the text it answers when Home Assistant drops away during it.
 * "save": a save place (`@SavePlace()`): what the user typed waits in the page and a button named
 * "Speichern", "In HA speichern" or "Anlegen" (or Enter in a name field) sends it again; the text
 * says part of it may be saved and to save again. "retry": everything else; the text says to try
 * again. A new route goes in here with its choice (owner 22.12.2026, Session 146 point 4).
 */
const WRITE_ROUTES: Record<string, "save" | "retry"> = {
  // MCP access and AI plans: switches and one-click actions
  "PUT mcp": "retry",
  "POST mcp/token": "retry",
  "POST ai-plans/:planId/apply": "retry",
  "POST ai-plans/:planId/reject": "retry",
  // Login in HomeAce's own container: starting, fetching the key and logging out write nothing into HA
  "POST auth/login": "retry",
  "POST auth/logout": "retry",
  "POST auth/session": "retry",
  // Areas: the dialog with a name ("Anlegen", "Speichern")
  "POST areas": "save",
  "PATCH areas/:areaId": "save",
  "DELETE areas/:areaId": "retry",
  // Battery: settings and the dialogs save; type and watch are one click on a device
  "PUT battery/settings": "save",
  "POST battery/notify": "save",
  "PUT battery/notify/targets": "save",
  "PUT battery/devices/:deviceId/type": "retry",
  "PUT battery/devices/:deviceId/watch": "retry",
  // Blueprints: filling in, values, import ("Speichern") and own blueprints save
  "POST blueprints/flows": "save",
  "POST blueprints/flows/running": "retry",
  "PUT blueprints/flows/:entityId/values": "save",
  "POST blueprints/check": "retry",
  "POST blueprints/yaml-value": "retry",
  "POST blueprints/import": "save",
  "POST blueprints/import/plan": "retry",
  "DELETE blueprints": "retry",
  "POST blueprints/own": "save",
  "POST blueprints/own/versions/restart": "retry",
  "POST blueprints/own/plan": "retry",
  "POST blueprints/own/names": "retry",
  "PUT blueprints/own": "save",
  "POST blueprints/own/copy": "retry",
  // "Auf Version N umstellen" and "Automation auf die Blueprint umstellen": no save button
  "POST blueprints/flows/:entityId/move": "retry",
  "POST blueprints/flows/:entityId/adopt": "retry",
  // Folders: a typed name saves, everything else is a click or a drag
  "POST categories/rename": "save",
  "POST categories/cleanup/preview": "retry",
  "POST categories/cleanup/apply": "retry",
  "POST categories/cleanup/ignore": "retry",
  "DELETE categories/cleanup/ignore": "retry",
  "POST entities/move": "retry",
  "POST entities/:entityId/move": "retry",
  "PUT folders/order": "retry",
  "PUT folders/color": "retry",
  "POST folders": "save",
  "DELETE folders": "retry",
  "POST checkup/ignore": "retry",
  "DELETE checkup/ignore": "retry",
  // Flows
  "POST entries/:entityId/duplicate": "retry",
  "PUT editor/flows/:entityId": "save",
  "POST flows": "save",
  "DELETE flows/:entityId": "retry",
  // Entities: the forms under "Eigenschaften" save
  "POST entities/bulk": "retry",
  "PATCH entities/:entityId": "save",
  "PATCH entities/:entityId/display": "save",
  "PATCH entities/:entityId/extras": "save",
  "POST entities/:entityId/device-area": "retry",
  "PUT entity-sorting/memory": "retry",
  "POST entity-sorting/moves": "retry",
  "POST entity-sorting/undo": "retry",
  // Entries: the form and the name field save; "Angleichen", moving, start and on/off do not
  "POST entries/align-names": "retry",
  // A save place only when the body has a name or an icon (`onlyWith`, see the interceptor spec)
  "PATCH entries/:entityId": "save",
  "PATCH entries/:entityId/extras": "save",
  "POST entries/:entityId/move": "retry",
  "POST entries/:entityId/run": "retry",
  "POST entries/:entityId/turn-on": "retry",
  "POST entries/:entityId/turn-off": "retry",
  // Helpers
  "POST helpers": "save",
  "POST helpers/groups": "save",
  "POST helpers/switch-as": "save",
  "POST helpers/templates": "save",
  "PUT helpers/:entityId/settings": "save",
  "PUT helpers/:entityId/group": "save",
  "PUT helpers/:entityId/template": "save",
  // "Setzen", "+", "Starten": one value at once, nothing is half saved
  "POST helpers/:entityId/value": "retry",
  "DELETE helpers/:entityId": "retry",
  // Labels
  "POST labels": "save",
  "PATCH labels/:labelId": "save",
  "DELETE labels/:labelId": "retry",
  // Kept preferences are written without a click
  "POST preferences/import": "retry",
  "PUT preferences/:name": "retry",
  // "Entity-ID ändern": the button says "ID ändern"
  "POST entries/:entityId/rename": "retry",
  // Scenes: saving saves, "Ausprobieren" and back do not
  "POST scenes": "save",
  "PUT scenes/:entityId": "save",
  "POST scenes/:entityId/preview": "retry",
  "DELETE scenes/:entityId": "retry",
  "POST scenes/:entityId/restore": "retry",
  // The minute tick of an open page: throws away the shared reading, writes nothing into HA
  "POST snapshot/renew": "retry",
  "POST templates/render": "retry",
  // Own themes
  "POST themes": "save",
  "PUT themes/:id": "save",
  "DELETE themes/:id": "retry",
  // "Die letzten 20 merken"
  "PUT traces/:entityId/stored": "retry",
  // Versions: a typed name saves; bringing back and closing are clicks
  "POST versions/trash/:kind/:key/restore": "retry",
  "PUT versions/:entityId/:versionId/name": "save",
  "POST versions/:entityId/close": "retry",
  "POST versions/:entityId/:versionId/restore": "retry",
};

/**
 * The routes that say more than "Nichts gespeichert." (save places) or "Nichts geändert." (all
 * others) when the entity ID is another entry's by now (0.18, `SameEntryInterceptor`).
 */
const HANDED_ON_ROUTES: Record<string, string> = {
  "DELETE flows/:entityId": "ENTRY_HANDED_ON_DELETE",
  "DELETE scenes/:entityId": "ENTRY_HANDED_ON_DELETE",
  "DELETE helpers/:entityId": "ENTRY_HANDED_ON_DELETE",
  "POST entries/:entityId/move": "ENTRY_HANDED_ON_MOVE",
  "POST entities/:entityId/move": "ENTRY_HANDED_ON_MOVE",
  "POST entries/:entityId/duplicate": "ENTRY_HANDED_ON_DUPLICATE",
  "POST entries/:entityId/run": "ENTRY_HANDED_ON_RUN",
  "POST entries/:entityId/turn-on": "ENTRY_HANDED_ON_SWITCH",
  "POST entries/:entityId/turn-off": "ENTRY_HANDED_ON_SWITCH",
  "POST versions/:entityId/:versionId/restore": "ENTRY_HANDED_ON_RESTORE",
  "POST helpers/switch-as": "ENTRY_HANDED_ON_CREATE",
};

describe("the entity ID is another entry's by now: which text a route answers", () => {
  const writes = allRoutes().filter((route) => !route.key.startsWith("GET "));

  it("says what did not happen where neither saving nor changing fits", () => {
    const own = writes.flatMap(({ key, handedOn }) => (handedOn ? [[key, handedOn.message]] : []));
    expect(Object.fromEntries(own)).toEqual(HANDED_ON_ROUTES);
  });

  it("names the body field only where the path has no entity ID", () => {
    const inBody = writes.filter((route) => route.handedOn?.idIn);
    expect(inBody.map((route) => [route.key, route.handedOn?.idIn])).toEqual([
      ["POST helpers/switch-as", "switchId"],
    ]);
  });
});

describe("save places: which text a route answers when Home Assistant drops away", () => {
  const routes = allRoutes();
  const writes = routes.filter((route) => !route.key.startsWith("GET "));

  it("finds the controllers", () => {
    expect(writes.length).toBeGreaterThan(80);
  });

  it("lists every write route with its choice, and no route that is gone", () => {
    expect(writes.map((route) => route.key).sort()).toEqual(Object.keys(WRITE_ROUTES).sort());
  });

  it("marks exactly the routes listed as save places with @SavePlace()", () => {
    const marked = writes.filter((route) => route.isSavePlace).map((route) => route.key);
    const listed = Object.keys(WRITE_ROUTES).filter((key) => WRITE_ROUTES[key] === "save");
    expect(marked.sort()).toEqual(listed.sort());
  });

  it("never marks a route that only reads", () => {
    const reading = routes.filter((route) => route.key.startsWith("GET ") && route.isSavePlace);
    expect(reading).toEqual([]);
  });
});
