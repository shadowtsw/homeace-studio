import { get as httpGet, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { Logger, type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";

import { McpHttpServer } from "../ai/mcp-http.server";
import { API_PREFIX } from "../app.constants";
import { AppModule } from "../app.module";
import { HIDDEN_STATE_FIELD } from "../core/helpers/hiddenText";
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

/** A script that only got the value handed over: neither it nor HA's errors name the helper. */
const SCRIPT_KEY = "unlock_door";
const SCRIPT = `script.${SCRIPT_KEY}`;
const SCRIPT_CONFIG = {
  alias: "Unlock door",
  sequence: [{ action: "number.set_value", data: { value: "{{ code }}" } }],
};
const scriptRun = (run_id: string): DemoTrace => ({
  domain: "script",
  item_id: SCRIPT_KEY,
  run_id,
  state: "stopped",
  script_execution: "error",
  last_step: "sequence/0",
  timestamp: { start: at, finish: at },
  error: `Value ${SECRET} for number.door is outside valid range 0 - 100`,
  context: { id: "c", parent_id: null, user_id: null },
  config: SCRIPT_CONFIG,
  trace: {
    "sequence/0": [
      { path: "sequence/0", timestamp: at, error: `int got invalid input '${SECRET}'` },
    ],
  },
});
/** HA only lists this one, its whole run is gone. */
const DROPPED_RUN = "script-run-dropped";

function homeWithPin(): FakeHa {
  const home = createDemoHome();
  const traces = [...home.traces, RUN, scriptRun("script-run"), scriptRun(DROPPED_RUN)];
  const fake = new FakeHa({ ...home, traces });
  const answer = fake.call.bind(fake);
  jest.spyOn(fake, "call").mockImplementation((command) => {
    if (command.type === HA_COMMAND.traceGet && command.payload?.run_id === DROPPED_RUN) {
      throw new Error("not found");
    }
    return answer(command);
  });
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
  fake.restPost({ path: HA_REST_PATH.scriptConfig + SCRIPT_KEY, body: SCRIPT_CONFIG });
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
  const ids = [PIN, SCENE, FLOW, SCRIPT, OPEN_TEXT];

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

  type Change = { method: "put" | "post" | "delete"; path: string; body?: object };

  const ask = (path: string) => request(server).get(`/${API_PREFIX}${path}`);
  const change = ({ method, path, body }: Change) =>
    request(server)[method](`/${API_PREFIX}${path}`).send(body);
  const storedEntities = () =>
    (
      fake.restGet(HA_REST_PATH.sceneConfig + SCENE_ID) as {
        entities: Record<string, unknown>;
      }
    ).entities;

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

  it("is left out of HA's errors, whose other words stay", async () => {
    const { body } = (await ask(`/traces/${SCRIPT}`)) as {
      body: { data: { runs: { error: string; steps: { error: string }[] }[] } };
    };
    const { runs } = body.data;

    expect(runs).toHaveLength(2);
    for (const { error } of runs) {
      expect(error).toBe("Value … for number.door is outside valid range 0 - 100");
    }
    expect(runs.flatMap((run) => run.steps.map((step) => step.error))).toEqual([
      "int got invalid input '…'",
    ]);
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
    const before = JSON.stringify(storedEntities()[PIN]);
    expect(before).toContain(SECRET);

    // Another member changes, this one goes back as the browser got it
    const entities = { ...loaded, [OPEN_TEXT]: { state: "Hello" } };
    const answer = await request(server)
      .put(`/${API_PREFIX}/scenes/${SCENE}`)
      .send({ entities, base: loaded });

    expect(answer.status).toBe(200);
    expect(answer.text).not.toContain(SECRET);
    expect(JSON.stringify(storedEntities()[PIN])).toBe(before);
    expect(storedEntities()[OPEN_TEXT]).toEqual({ state: "Hello" });
  });

  it("is not emptied in the scene by a page still open from before the update", async () => {
    type Now = { state?: string; attributes: Record<string, unknown> };
    const { body } = (await ask(`/scenes/device/${PIN}`)) as { body: { data: { current: Now } } };
    const { state, attributes } = body.data.current;
    const before = JSON.stringify(storedEntities());

    // "Aktuellen Zustand übernehmen" and "Speichern", as HomeAce up to 0.17 sent them
    const entities = { [PIN]: { state, ...attributes }, [OPEN_TEXT]: { state: "Hello again" } };
    const answers = [
      await change({ method: "put", path: `/scenes/${SCENE}`, body: { entities } }),
      await change({
        method: "post",
        path: `/scenes/${SCENE}/preview`,
        body: { entities, trialId: "trial-old-page" },
      }),
    ];

    for (const { status, body: answer } of answers) {
      expect({ status, message: (answer as { message: string }).message }).toEqual({
        status: 400,
        message: "SCENE_HIDDEN_VALUE_OPEN",
      });
    }
    expect(JSON.stringify(storedEntities())).toBe(before);
  });

  it("is in no answer to a change of the scene, its versions or the trash", async () => {
    type View = { devices: { entityId: string; values: Record<string, unknown> }[] };
    type Versions = { versions: { id: string }[] };
    const swept: string[] = [];
    async function answerTo<Data>(options: Change): Promise<Data> {
      const answer = await change(options);
      const { status, text } = answer;
      const isShown = text.includes(SECRET);
      const { method, path } = options;
      expect({ method, path, isShown, isOk: status < 300 }).toEqual({
        method,
        path,
        isShown: false,
        isOk: true,
      });
      swept.push(path);
      return (answer.body as { data: Data }).data;
    }
    const versionsPath = `/versions/${SCENE}`;
    const scenePath = `/scenes/${SCENE}`;

    // Save, preview and its way back, a copy
    const { body } = (await ask(scenePath)) as { body: { data: View } };
    const loaded = Object.fromEntries(body.data.devices.map((d) => [d.entityId, d.values]));
    const entities = { ...loaded, [OPEN_TEXT]: { state: "Good evening" } };
    const saved = await answerTo<View>({ method: "put", path: scenePath, body: { entities } });
    expect(JSON.stringify(saved)).toContain(HIDDEN_STATE_FIELD);
    const trialId = "trial-of-the-sweep";
    await answerTo({ method: "post", path: `${scenePath}/preview`, body: { entities, trialId } });
    await answerTo({ method: "post", path: `${scenePath}/restore`, body: { trialId } });
    const copyPath = `/entries/${SCENE}/duplicate`;
    await answerTo({ method: "post", path: copyPath, body: { name: "Copy with PIN" } });

    // Versions: close the open one, name it, bring it back
    const { versions } = await answerTo<Versions>({
      method: "post",
      path: `${versionsPath}/close`,
    });
    expect(JSON.stringify(versions)).toContain(HIDDEN_STATE_FIELD);
    const versionPath = `${versionsPath}/${versions[0]?.id}`;
    await answerTo({ method: "put", path: `${versionPath}/name`, body: { name: "Evening" } });
    await answerTo({ method: "post", path: `${versionPath}/restore` });

    // Into the trash and out again
    const before = JSON.stringify(storedEntities()[PIN]);
    await answerTo({ method: "delete", path: scenePath });
    expect((await ask("/versions/trash")).text).toContain(SCENE_ID);
    expect((await ask("/versions/trash")).text).not.toContain(SECRET);
    await answerTo({ method: "post", path: `/versions/trash/scene/${SCENE_ID}/restore` });

    expect(swept).toHaveLength(9);
    expect(before).toContain(SECRET);
    expect(JSON.stringify(storedEntities()[PIN])).toBe(before);
  });
});
