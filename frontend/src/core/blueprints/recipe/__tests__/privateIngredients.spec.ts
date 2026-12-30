// Copied from core/blueprints/recipe/__tests__/privateIngredients.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { keyFromName } from "../ingredientKey";
import { PRIVATE_IN, PRIVATE_KIND } from "../privateBit";
import { privateBitsIn } from "../privateBits";
import { emptyRecipe, INGREDIENT_ROLE, type Ingredient, type Recipe } from "../recipe";

const text = (key: string, value: unknown, extra: Partial<Ingredient> = {}): Ingredient => ({
  key,
  name: key,
  description: "",
  selector: { kind: "text", options: {} },
  field: "text",
  role: INGREDIENT_ROLE.optional,
  default: value,
  section: null,
  ...extra,
});

const recipeOf = (ingredients: Ingredient[], actions: unknown[] = []): Recipe => ({
  ...emptyRecipe(),
  ingredients,
  flow: { actions },
});

const found = (recipe: Recipe) =>
  privateBitsIn(recipe).bits.map((bit) => [bit.kind, bit.value, bit.where.in, bit.isStrong]);

const input = (key: string) => ({ "!input": key });
const SECRET = [PRIVATE_KIND.secret, "hunter2", PRIVATE_IN.default, true];

describe("what an ingredient brings along when it is shared (0.18, Fund 178)", () => {
  it("judges a default like a fixed value where it stands in the flow", () => {
    const ingredients = [text("word", "hunter2"), text("who", "123456789"), text("room", "bath")];
    const actions = [
      { action: "rest_command.open", data: { password: input("word") } },
      { action: "telegram_bot.send_message", data: { chat_id: input("who") } },
      { action: "light.turn_on", target: { area_id: input("room") } },
    ];
    expect(found(recipeOf(ingredients, actions))).toEqual([
      SECRET,
      [PRIVATE_KIND.contact, "123456789", PRIVATE_IN.default, false],
      [PRIVATE_KIND.area, "bath", PRIVATE_IN.default, false],
    ]);
  });

  it("names a default by the ingredient's own key and by a field that hides its text", () => {
    const hidden = { selector: { kind: "text", options: { type: "password" } } };
    expect(found(recipeOf([text("api_key", "hunter2")]))).toEqual([SECRET]);
    expect(found(recipeOf([text("wlan_passwort", "hunter2")]))).toEqual([SECRET]);
    expect(found(recipeOf([text("word", "hunter2", hidden)]))).toEqual([SECRET]);
    expect(found(recipeOf([text("word", 1234, hidden)]))).toEqual([
      [PRIVATE_KIND.secret, "1234", PRIVATE_IN.default, true],
    ]);
  });

  it("names the code of an alarm or a lock, fixed and as a default", () => {
    const secret = (value: string, where: string) => [PRIVATE_KIND.secret, value, where, true];
    const fixed = { action: "lock.unlock", data: { code: "9876" } };
    expect(found(recipeOf([], [fixed]))).toEqual([secret("9876", PRIVATE_IN.flow)]);

    const disarm = { action: "alarm_control_panel.alarm_disarm", data: { code: input("word") } };
    expect(found(recipeOf([text("word", 4711)], [disarm]))).toEqual([
      secret("4711", PRIVATE_IN.default),
    ]);
  });

  it.each([
    "Alarmcode",
    "PIN Haustür",
    "WLAN-Schlüssel",
    "Geheimzahl",
    "Zugangsdaten",
    "Alarmcode2",
    "Passphrase",
    "Private key",
    "WiFi key",
    "Access token",
    "Passwörter",
    "Clé wifi",
    "Mots de passe",
    "Phrase secrète",
    "Digicode",
    "Contraseñas",
    "Clave wifi",
    "Código alarma",
    "Secreto",
  ])("knows an ingredient named %s for a secret by its key", (name) => {
    expect(found(recipeOf([text(keyFromName(name, []), "4711")]))).toEqual([
      [PRIVATE_KIND.secret, "4711", PRIVATE_IN.default, true],
    ]);
  });

  it.each([
    "Пароль WiFi",
    "WiFi key",
    "PIN2",
    "Ключей",
    "Код сигнализации",
    "Ключ",
    "ПИН двери",
    "Токен",
    "AlarmPIN",
    "TürPIN",
  ])("knows an ingredient named %s for a secret by its name, the key says nothing", (name) => {
    expect(found(recipeOf([text("input", "4711", { name })]))).toEqual([
      [PRIVATE_KIND.secret, "4711", PRIVATE_IN.default, true],
    ]);
  });

  it.each([
    "accessToken",
    "X-Api-Key",
    "authorization",
    "passphrase",
    "psk",
    "private_key",
    "codes",
  ])("knows a value under %s for a secret", (key) => {
    expect(
      found(recipeOf([], [{ action: "rest_command.open", data: { [key]: "hunter2" } }])),
    ).toEqual([[PRIVATE_KIND.secret, "hunter2", PRIVATE_IN.flow, true]]);
  });

  it("names the login of a header without its kind, fixed and filled in", () => {
    const word = text("word", "hunter2", { bridges: [{ variable: "w" }] });
    const call = (authorization: string) => ({
      action: "rest_command.open",
      data: { authorization },
    });
    expect(found(recipeOf([], [call("Basic dXNlcjpwYXNz")]))).toEqual([
      [PRIVATE_KIND.secret, "dXNlcjpwYXNz", PRIVATE_IN.flow, true],
    ]);
    expect(found(recipeOf([word], [call("Basic {{ w }}")]))).toEqual([SECRET]);
  });

  it.each(["X-Auth-Token", "x-access-token", "X-Api-Key", "Proxy-Authorization", "authorization"])(
    "names a default filled into a longer text under %s",
    (key) => {
      const word = text("word", "hunter2", { bridges: [{ variable: "w" }] });
      const headers = { [key]: "Bearer {{ w }}, x" };
      expect(found(recipeOf([word], [{ action: "rest_command.open", data: { headers } }]))).toEqual(
        [SECRET],
      );
    },
  );

  it.each([
    "Helligkeit",
    "Tastenbelegung",
    "Clever heizen",
    "Spinning",
    "Кодек",
    "Keypad",
    "Max tokens",
    "Secretary",
  ])("takes an ingredient named %s for no secret", (name) => {
    expect(found(recipeOf([text(keyFromName(name, []), "4711", { name })]))).toEqual([]);
  });

  it("takes the pins of a map or a board for no secret", () => {
    expect(found(recipeOf([text("map_first_pin", "Home"), text("pin", 12)]))).toEqual([]);
  });

  it("follows the name formulas read the ingredient by", () => {
    const word = text("word", "hunter2", { bridges: [{ variable: "w" }] });
    const header = { headers: { authorization: "Bearer {{ w }}", host: "{{ states('x') }}" } };
    const query = { url: "https://example.org/open?token={{ w | trim }}&door={{ door }}" };
    for (const data of [{ password: "{{ w }}" }, query]) {
      expect(found(recipeOf([word], [{ action: "rest_command.open", data }]))).toContainEqual(
        SECRET,
      );
    }
    const long = text("word", "hunter22", { bridges: [{ variable: "w" }] });
    expect(found(recipeOf([long], [{ action: "rest_command.open", data: header }]))).toEqual([
      [PRIVATE_KIND.secret, "hunter22", PRIVATE_IN.default, true],
    ]);
    const renamed = text("word", "hunter2", { bridges: [{ variable: "token" }] });
    expect(found(recipeOf([renamed]))).toEqual([SECRET]);
  });

  it("looks into the options of a selection, but takes no choice for a key by its name", () => {
    const options = ["basic", { value: "max@example.org", label: "+49 170 1234567" }];
    const choice = (key: string) =>
      text(key, "basic", { selector: { kind: "select", options: { options } }, field: "select" });
    expect(found(recipeOf([choice("auth")]))).toEqual([
      [PRIVATE_KIND.contact, "max@example.org", PRIVATE_IN.option, false],
      [PRIVATE_KIND.contact, "+49 170 1234567", PRIVATE_IN.option, false],
    ]);
  });

  it("takes the name of an action for no thing, but names a phone and an own script", () => {
    const options = ["tts.cloud_say", "notify.mobile_app_pixel"];
    const choice = text("say", "tts.cloud_say", {
      selector: { kind: "select", options: { options } },
      field: "select",
    });
    expect(found(recipeOf([choice], [{ action: input("say") }]))).toEqual([
      [PRIVATE_KIND.phone, "notify.mobile_app_pixel", PRIVATE_IN.option, false],
    ]);
    const script = text("say", "script.good_night");
    expect(found(recipeOf([script], [{ action: input("say") }]))).toEqual([
      [PRIVATE_KIND.entity, "script.good_night", PRIVATE_IN.default, false],
    ]);
  });

  it("reads the words of sections and the author", () => {
    const section = { key: "more", name: "For light.bath", description: "", icon: "" };
    const recipe: Recipe = {
      ...recipeOf([]),
      author: "Max <max@example.org>",
      sections: [{ ...section, collapsed: false, inputs: [] }],
    };
    expect(found(recipe)).toEqual([
      [PRIVATE_KIND.entity, "light.bath", PRIVATE_IN.section, false],
      [PRIVATE_KIND.contact, "max@example.org", PRIVATE_IN.author, false],
    ]);
  });

  it("stays quiet about ordinary defaults", () => {
    const actions = [
      { action: "light.turn_on", data: { brightness_pct: input("level"), effect: input("look") } },
      { wait_for_trigger: [{ trigger: "state", to: input("to") }] },
      { variables: { note: "{{ greeting }} from {{ name }}" } },
    ];
    const greeting = text("greeting", "Good morning", { bridges: [{ variable: "greeting" }] });
    const ingredients = [text("level", 40), text("look", "rainbow"), text("to", "on"), greeting];
    expect(privateBitsIn(recipeOf(ingredients, actions)).bits).toEqual([]);
  });
});

describe("a secret in a list or written in a formula", () => {
  const values = (recipe: Recipe) =>
    privateBitsIn(recipe)
      .bits.filter((bit) => bit.kind === PRIVATE_KIND.secret)
      .map((bit) => bit.value);
  const unlock = (code: unknown) => recipeOf([], [{ action: "lock.unlock", data: { code } }]);

  it("names every item of a list", () => {
    expect(values(unlock(["1234", 5678]))).toEqual(["1234", "5678"]);
    expect(values(recipeOf([text("api_key", ["hunter2"])]))).toEqual(["hunter2"]);
  });

  it("names the fixed texts a formula puts out", () => {
    expect(values(unlock("{{ '9876' }}"))).toEqual(["9876"]);
    expect(values(unlock("{{ '1111' if is_state('sun.sun', 'on') else '2222' }}"))).toEqual([
      "1111",
      "2222",
    ]);
    expect(values(unlock("{% if x %}3333{% else %}{{ 4444 }}{% endif %}"))).toEqual([
      "3333",
      "4444",
    ]);
  });

  it("leaves alone what a formula only reads or compares", () => {
    const reads = "{{ states('input_text.door') | default('unknown') }}";
    expect(values(unlock(reads))).toEqual([]);
    expect(values(unlock("{% if mode == 'night' %}{{ pin }}{% endif %}"))).toEqual([]);
    expect(values(recipeOf([], [{ data: { authorization: "Bearer {{ t }}" } }]))).toEqual([]);
  });

  it("keeps every other line about such a value", () => {
    const bits = found(recipeOf([text("password", ["someone@mail.example"])]));
    expect(bits.map(([kind]) => kind).sort()).toEqual([PRIVATE_KIND.contact, PRIVATE_KIND.secret]);
  });
});
