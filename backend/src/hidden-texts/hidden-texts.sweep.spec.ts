import { get as httpGet, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { Logger, type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";

import { McpHttpServer } from "../ai/mcp-http.server";
import { API_PREFIX } from "../app.constants";
import { AppModule } from "../app.module";
import { DEMO_ENV } from "../demo/demo.constants";
import { createDemoHome } from "../demo/demo-home";
import type { DemoTrace } from "../demo/demo-traces";
import { FakeHa } from "../demo/fake-ha";
import { FAKE_HA, HA_COMMAND, HA_REST_PATH } from "../ha/ha.constants";
import { LIVE_STATES_MS } from "../live/live.service";

jest.mock("@nestjs/config", () => jest.requireActual<object>("../nest-config.stub"));

/**
 * No answer may hold the value of a password helper (Fund 163). The endpoints come from Nest's own
 * router, so a new GET route is swept without anybody thinking of it. The home holds the value where
 * HA keeps it: in the state, in a scene, in runs with their triggers, comparisons and errors.
 */
const SECRET = "Geheim-7351-Zebra";
const CHANGED_SECRET = "Neu-Geheim-9924-Zebra";
const PIN = "input_text.house_pin";
const OPEN_TEXT = "input_text.welcome_message";
const OPEN_VALUE = "Welcome home";
const SCENE_ID = "4711";
const SCENE = "scene.with_pin";
const FLOW_ID = "4712";
const FLOW = "automation.with_pin";

/** The one endpoint that shows it: the tab "Value". */
const VALUE_ROUTE = "/helpers/:entityId/value";

const FLOW_CONFIG = {
  id: FLOW_ID,
  alias: "With PIN",
  triggers: [{ trigger: "state", entity_id: PIN }],
  conditions: [
    { condition: "state", entity_id: PIN, state: "wanted" },
    { condition: "state", entity_id: "sensor.wind_speed", state: PIN },
  ],
  actions: [{ action: "input_text.set_value", target: { entity_id: PIN }, data: { value: "x" } }],
};

const at = "2026-12-29T10:00:00.000Z";
const RUN: DemoTrace = {
  domain: "automation",
  item_id: FLOW_ID,
  run_id: "pin-run",
  state: "stopped",
  script_execution: "error",
  last_step: "condition/0",
  timestamp: { start: at, finish: at },
  trigger: `state of ${PIN}`,
  error: `In 'numeric_state' condition: entity ${PIN} state '${SECRET}' cannot be processed`,
  context: { id: "c", parent_id: null, user_id: null },
  config: FLOW_CONFIG,
  trace: {
    "trigger/0": [
      {
        path: "trigger/0",
        timestamp: at,
        changed_variables: {
          trigger: {
            entity_id: PIN,
            from_state: { state: SECRET, attributes: { mode: "password" } },
            to_state: { state: SECRET, attributes: { mode: "password" } },
          },
        },
      },
    ],
    "condition/0/entity_id/0": [
      {
        path: "condition/0/entity_id/0",
        timestamp: at,
        result: { result: false, state: SECRET, wanted_state: "wanted" },
      },
    ],
    "condition/1/entity_id/0": [
      {
        path: "condition/1/entity_id/0",
        timestamp: at,
        result: { result: false, state: "5", wanted_state: SECRET },
      },
    ],
    "action/0": [
      {
        path: "action/0",
        timestamp: at,
        result: { params: { service_data: { value: SECRET } } },
        error: `Invalid value '${SECRET}'`,
      },
    ],
  },
};

function homeWithPin(): FakeHa {
  const home = createDemoHome();
  const fake = new FakeHa({ ...home, traces: [...home.traces, RUN] });
  fake.call({
    type: "input_text/create",
    payload: { name: "House PIN", min: 0, max: 100, mode: "password" },
  });
  setPin(fake, SECRET);

  const states = fake.call({ type: HA_COMMAND.getStates }) as { entity_id: string }[];
  const pin = states.find((state) => state.entity_id === PIN) as unknown as {
    state: string;
    attributes: Record<string, unknown>;
  };
  const entities = {
    [PIN]: { state: pin.state, ...pin.attributes },
    [OPEN_TEXT]: { state: OPEN_VALUE },
  };
  fake.restPost({
    path: HA_REST_PATH.sceneConfig + SCENE_ID,
    body: { id: SCENE_ID, name: "With PIN", entities },
  });
  fake.restPost({ path: HA_REST_PATH.automationConfig + FLOW_ID, body: FLOW_CONFIG });
  return fake;
}

function setPin(fake: FakeHa, value: string): void {
  fake.call({
    type: HA_COMMAND.callService,
    payload: {
      domain: "input_text",
      service: "set_value",
      service_data: { value },
      target: { entity_id: PIN },
    },
  });
}

type RouteLayer = { route?: { path: string; methods: Record<string, boolean> } };

/** Every GET route Nest has registered, without the API's prefix. */
function getRoutes(app: INestApplication): string[] {
  const { router } = app.getHttpAdapter().getInstance() as { router: { stack: RouteLayer[] } };
  const routes = router.stack.flatMap(({ route }) => (route?.methods.get ? [route.path] : []));

  return routes.map((path) => path.replace(`/${API_PREFIX}`, ""));
}

/** A route with its parameters filled in by the entities that hold the value. */
function urlsOf(route: string): string[] {
  const ids = [PIN, SCENE, FLOW, OPEN_TEXT];

  return route.includes(":") ? ids.map((id) => route.replace(/:\w+/g, id)) : [route];
}

describe("the value of a password helper", () => {
  const demoBefore = process.env[DEMO_ENV];
  let app: INestApplication;
  let fake: FakeHa;
  let server: Server;

  beforeAll(async () => {
    process.env[DEMO_ENV] = "true";
    Logger.overrideLogger(false);
    jest.spyOn(McpHttpServer.prototype, "start").mockResolvedValue(0);
    fake = homeWithPin();
    const built = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(FAKE_HA)
      .useValue(fake)
      .compile();
    app = built.createNestApplication({ logger: false });
    app.setGlobalPrefix(API_PREFIX);
    await app.listen(0, "127.0.0.1");
    server = app.getHttpServer() as Server;
  });

  afterAll(async () => {
    await app.close();
    jest.restoreAllMocks();
    if (demoBefore === undefined) delete process.env[DEMO_ENV];
    else process.env[DEMO_ENV] = demoBefore;
  });

  const ask = (path: string) => request(server).get(`/${API_PREFIX}${path}`);

  it("is in no answer of any GET endpoint but the one of the tab Value", async () => {
    const routes = getRoutes(app).filter((route) => route !== "/events");
    const swept: string[] = [];

    for (const route of routes) {
      for (const url of urlsOf(route)) {
        const { status, text } = await ask(url);
        if (status === 200) swept.push(route);
        const isShown = text.includes(SECRET);
        expect({ url, isShown }).toEqual({ url, isShown: route === VALUE_ROUTE && isShown });
      }
    }

    // The sweep reached what it is about, and the value is really there to be found
    expect(routes.length).toBeGreaterThan(40);
    for (const route of [
      "/entries",
      "/entities",
      "/checkup",
      "/scenes/:entityId",
      "/scenes/device/:deviceId",
      "/traces/:entityId",
      "/versions/:entityId",
      "/helpers/:entityId/settings",
      "/dependencies/:entityId",
      "/editor/flows/:entityId",
    ]) {
      expect(swept).toContain(route);
    }
    expect((await ask(`/helpers/${PIN}/value`)).text).toContain(SECRET);
  });

  it("is named as hidden, and an open text goes on as it is", async () => {
    const lists = [await ask("/entries"), await ask("/entities")];

    for (const { body } of lists as { body: { data: Record<string, unknown>[] } }[]) {
      const of = (id: string) => body.data.find((item) => item.entityId === id);
      expect(of(PIN)).toMatchObject({ state: "", isStateHidden: true });
      expect(of(OPEN_TEXT)).toMatchObject({ state: OPEN_VALUE });
      expect(of(OPEN_TEXT)).not.toHaveProperty("isStateHidden");
    }
  });

  it(
    "is in no live message",
    async () => {
      const { port } = server.address() as AddressInfo;
      const received = await new Promise<string>((resolve, reject) => {
        let text = "";
        const stream = httpGet({ host: "127.0.0.1", port, path: `/${API_PREFIX}/events` });
        stream.on("error", reject);
        stream.on("response", (answer) => {
          // The stream is open: what changes now is sent
          setTimeout(() => setPin(fake, CHANGED_SECRET), 100);
          answer.on("data", (chunk: Buffer) => {
            text += chunk.toString("utf8");
            if (!text.includes('"type":"states"')) return;
            stream.destroy();
            resolve(text);
          });
          answer.on("error", () => undefined);
        });
      });

      expect(received).toContain(PIN);
      expect(received).toContain('"isStateHidden":true');
      expect(received).not.toContain(CHANGED_SECRET);
    },
    LIVE_STATES_MS * 5,
  );

  it("comes back from the browser into the scene as it was", async () => {
    type Device = { entityId: string; values: Record<string, unknown> };
    const { body } = (await ask(`/scenes/${SCENE}`)) as { body: { data: { devices: Device[] } } };
    const loaded = Object.fromEntries(body.data.devices.map((d) => [d.entityId, d.values]));
    const stored = () =>
      fake.restGet(HA_REST_PATH.sceneConfig + SCENE_ID) as { entities: Record<string, unknown> };
    const before = JSON.stringify(stored().entities[PIN]);
    expect(before).toContain(SECRET);

    // Another member changes, this one goes back as the browser got it
    const entities = { ...loaded, [OPEN_TEXT]: { state: "Hello" } };
    const answer = await request(server)
      .put(`/${API_PREFIX}/scenes/${SCENE}`)
      .send({ entities, base: loaded });

    expect(answer.status).toBe(200);
    expect(answer.text).not.toContain(SECRET);
    expect(JSON.stringify(stored().entities[PIN])).toBe(before);
    expect(stored().entities[OPEN_TEXT]).toEqual({ state: "Hello" });
  });
});
