// Copied from core/blueprints/recipe/__tests__/privateBits.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { PRIVATE_IN, PRIVATE_KIND } from "../privateBit";
import { MAX_PRIVATE_BITS, privateBitsIn } from "../privateBits";
import { emptyRecipe, INGREDIENT_ROLE, type Ingredient, type Recipe } from "../recipe";

const recipeOf = (flow: Recipe["flow"], ingredients: Ingredient[] = []): Recipe => ({
  ...emptyRecipe(),
  name: "Bewegungslicht",
  flow,
  ingredients,
});

const optional = (key: string, value: unknown): Ingredient => ({
  key,
  name: key,
  description: "",
  selector: { kind: "entity", options: {} },
  field: "thing",
  role: INGREDIENT_ROLE.optional,
  default: value,
  section: null,
});

const kinds = (recipe: Recipe) =>
  privateBitsIn(recipe).bits.map((bit) => [bit.kind, bit.value, bit.isStrong]);

/** The dummy's scene (version 85): a formula, a phone and a key in an address. */
const MOTION_LIGHT = {
  triggers: [{ trigger: "state", entity_id: { "!input": "motion" }, to: "on" }],
  conditions: [
    { condition: "template", value_template: "{{ states('sensor.helligkeit_flur') | int < 30 }}" },
  ],
  actions: [
    { action: "light.turn_on", target: { entity_id: { "!input": "light" } } },
    { action: "notify.mobile_app_handy_a", data: { message: "Licht an" } },
    {
      action: "rest_command.call",
      data: { url: "https://mein-zuhause.duckdns.org/hook?token=9f2c4e81a7b3d5e6f8091a2b3c4d5e6f" },
    },
  ],
};

describe("privateBitsIn", () => {
  it("finds the dummy's three: formula, phone and the key in an address, keys first", () => {
    expect(kinds(recipeOf(MOTION_LIGHT))).toEqual([
      [PRIVATE_KIND.secret, "9f2c4e81a7b3d5e6f8091a2b3c4d5e6f", true],
      [PRIVATE_KIND.entity, "sensor.helligkeit_flur", false],
      [PRIVATE_KIND.phone, "notify.mobile_app_handy_a", false],
      [PRIVATE_KIND.url, "https://mein-zuhause.duckdns.org/hook", false],
    ]);
  });

  it("says where each one sits and whether it is in a formula", () => {
    const { bits } = privateBitsIn(recipeOf(MOTION_LIGHT));
    const formula = bits.find((bit) => bit.kind === PRIVATE_KIND.entity);
    expect(formula?.where).toEqual({ in: PRIVATE_IN.flow, path: "conditions.0.value_template" });
    expect(formula?.isFormula).toBe(true);
    expect(bits.find((bit) => bit.kind === PRIVATE_KIND.phone)?.where).toEqual({
      in: PRIVATE_IN.flow,
      path: "actions.1.action",
    });
  });

  it("names a helper in place of a value as a fixed entity (R36-7)", () => {
    const flow = {
      triggers: [
        { trigger: "time", at: ["07:00:00", "input_datetime.weckzeit"] },
        { trigger: "numeric_state", entity_id: { "!input": "lux" }, above: "input_number.lux" },
        { trigger: "numeric_state", entity_id: { "!input": "lux" }, below: 30 },
      ],
      conditions: [
        { condition: "state", entity_id: { "!input": "mode" }, state: "input_select.wunsch" },
        { condition: "state", entity_id: { "!input": "mode" }, state: "on" },
      ],
      actions: [],
    };
    const { bits } = privateBitsIn(recipeOf(flow));

    expect(bits.map((bit) => [bit.kind, bit.value, bit.where])).toEqual([
      [
        PRIVATE_KIND.entity,
        "input_datetime.weckzeit",
        { in: PRIVATE_IN.flow, path: "triggers.0.at" },
      ],
      [PRIVATE_KIND.entity, "input_number.lux", { in: PRIVATE_IN.flow, path: "triggers.1.above" }],
      [
        PRIVATE_KIND.entity,
        "input_select.wunsch",
        { in: PRIVATE_IN.flow, path: "conditions.0.state" },
      ],
    ]);
  });

  it("reads a block's description too (Fund 17: HA's alias)", () => {
    const recipe = recipeOf({
      actions: [
        { alias: "Licht light.flur_decke an, siehe https://mein-zuhause.duckdns.org", delay: 1 },
      ],
    });
    const bits = privateBitsIn(recipe).bits;

    expect(bits.map((bit) => [bit.kind, bit.value])).toEqual(
      expect.arrayContaining([
        [PRIVATE_KIND.url, "https://mein-zuhause.duckdns.org"],
        [PRIVATE_KIND.entity, "light.flur_decke"],
      ]),
    );
    expect(bits.every((bit) => bit.where.in === PRIVATE_IN.flow)).toBe(true);
  });

  it("finds nothing in a blueprint whose things are all ingredients", () => {
    const flow = {
      triggers: [{ trigger: "sun", event: "sunset" }],
      conditions: [{ condition: "state", entity_id: "sun.sun", state: "below_horizon" }],
      actions: [
        { action: "light.turn_on", target: { entity_id: { "!input": "light" } } },
        { action: "notify.notify", data: { message: "Zuhause: {{ states('zone.home') }}" } },
      ],
    };
    expect(privateBitsIn(recipeOf(flow))).toEqual({ bits: [], hiddenCount: 0 });
  });

  it("names fixed IDs of every kind, people and zones apart, and never 'all'", () => {
    const flow = {
      triggers: [
        { trigger: "zone", entity_id: "person.anna", zone: "zone.arbeit", event: "leave" },
      ],
      actions: [
        {
          action: "light.turn_off",
          target: { area_id: "flur", floor_id: "og", label_id: "nachts", device_id: "a1b2" },
        },
        { action: "light.turn_off", target: { entity_id: "all" } },
      ],
    };
    expect(kinds(recipeOf(flow))).toEqual([
      [PRIVATE_KIND.person, "person.anna", false],
      [PRIVATE_KIND.zone, "zone.arbeit", false],
      [PRIVATE_KIND.area, "flur", false],
      [PRIVATE_KIND.floor, "og", false],
      [PRIVATE_KIND.label, "nachts", false],
      [PRIVATE_KIND.device, "a1b2", false],
    ]);
  });

  it("names the registry ID of a device block's entity like an entity ID (demo finding 5)", () => {
    const flow = {
      triggers: [
        {
          trigger: "device",
          device_id: { "!input": "ceiling_light" },
          domain: "light",
          entity_id: "0123456789abcdef0123456789abcdef",
          type: "turned_on",
        },
      ],
    };
    expect(kinds(recipeOf(flow))).toEqual([
      [PRIVATE_KIND.entity, "0123456789abcdef0123456789abcdef", false],
    ]);
  });

  it("looks into the defaults of ingredients", () => {
    const recipe = recipeOf(
      { actions: [{ action: "light.turn_on", target: { entity_id: { "!input": "lamp" } } }] },
      [optional("lamp", "light.wohnzimmer_decke")],
    );
    expect(privateBitsIn(recipe).bits).toEqual([
      expect.objectContaining({
        kind: PRIVATE_KIND.entity,
        value: "light.wohnzimmer_decke",
        where: { in: PRIVATE_IN.default, ingredient: "lamp", path: "" },
      }),
    ]);
  });

  it("finds webhook IDs, coordinates and values under key names", () => {
    const flow = {
      triggers: [{ trigger: "webhook", webhook_id: "flur-7f3a9c" }],
      actions: [
        { action: "rest_command.x", data: { api_key: "abc", password: "geheim", latitude: 52.52 } },
        { action: "rest_command.y", data: { headers: "Authorization: Bearer abcdefgh12345678" } },
      ],
    };
    expect(kinds(recipeOf(flow))).toEqual([
      [PRIVATE_KIND.secret, "abc", true],
      [PRIVATE_KIND.secret, "geheim", true],
      [PRIVATE_KIND.secret, "abcdefgh12345678", true],
      [PRIVATE_KIND.webhook, "flur-7f3a9c", false],
      [PRIVATE_KIND.coordinates, "52.52", false],
    ]);
  });

  it("takes long mixed runs as keys, but not long names made of words", () => {
    const flow = {
      actions: [
        {
          action: "script.turn_on",
          data: { variables: { note: "turn_on_all_lights_in_the_house_now" } },
        },
        { action: "script.turn_on", data: { variables: { note: "x9Kp2mQ7vR4tY8wZ3nB6cD1f" } } },
      ],
    };
    expect(kinds(recipeOf(flow))).toEqual([
      [PRIVATE_KIND.secret, "x9Kp2mQ7vR4tY8wZ3nB6cD1f", true],
    ]);
  });

  it("never takes an action name for a thing", () => {
    const flow = { actions: [{ action: "light.turn_on" }, { service: "switch.toggle" }] };
    expect(privateBitsIn(recipeOf(flow)).bits).toEqual([]);
  });

  it("reads the name, the description and the words of ingredients", () => {
    const recipe = {
      ...recipeOf({}, [{ ...optional("lamp", undefined), description: "Sonst light.flur_decke" }]),
      description: "Siehe https://example.org/anleitung?key=abc123",
    };
    expect(privateBitsIn(recipe).bits.map((bit) => [bit.kind, bit.value, bit.where])).toEqual([
      [
        PRIVATE_KIND.secret,
        "abc123",
        { in: PRIVATE_IN.words, ingredient: null, field: "description" },
      ],
      [
        PRIVATE_KIND.entity,
        "light.flur_decke",
        { in: PRIVATE_IN.words, ingredient: "lamp", field: "description" },
      ],
      [
        PRIVATE_KIND.url,
        "https://example.org/anleitung",
        { in: PRIVATE_IN.words, ingredient: null, field: "description" },
      ],
    ]);
  });

  it("lists one bit once per place and counts the rest past the limit", () => {
    const actions = Array.from({ length: MAX_PRIVATE_BITS + 5 }, (_, index) => ({
      action: "light.turn_on",
      target: { entity_id: `light.lampe_${index}` },
    }));
    const { bits, hiddenCount } = privateBitsIn(recipeOf({ actions }));
    expect(bits).toHaveLength(MAX_PRIVATE_BITS);
    expect(hiddenCount).toBe(5);
    expect(new Set(bits.map((bit) => bit.id)).size).toBe(MAX_PRIVATE_BITS);
  });
});

describe("privateBitsIn: a secret written into a formula", () => {
  const codeIn = (formula: string) =>
    kinds(recipeOf({ actions: [{ action: "lock.unlock", data: { code: formula } }] }));

  it("is found, and a formula too long to take apart does not hold the page up", () => {
    const formula = "{% if is_home %}98765{% endif %}";

    expect(codeIn(formula)).toContainEqual([PRIVATE_KIND.secret, "98765", true]);
    expect(codeIn(formula + "{{ '".repeat(6_000))).toEqual([]);
  });
});
