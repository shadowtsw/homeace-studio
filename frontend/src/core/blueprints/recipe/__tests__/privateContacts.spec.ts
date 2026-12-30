// Copied from core/blueprints/recipe/__tests__/privateContacts.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { PRIVATE_IN, PRIVATE_KIND } from "../privateBit";
import { privateBitsIn } from "../privateBits";
import { contactsInText } from "../privateContacts";
import { emptyRecipe, type Recipe } from "../recipe";

/**
 * "Bevor es rausgeht" (review 16.12., finding 4): what "Teilen" missed before, each kind with a
 * real piece of HA YAML (in the comment above it). Better one finding too many than one too few.
 */

const recipeOf = (flow: Recipe["flow"], description = ""): Recipe => ({
  ...emptyRecipe(),
  name: "Melder",
  description,
  flow,
});

const found = (recipe: Recipe) => privateBitsIn(recipe).bits.map((bit) => [bit.kind, bit.value]);

describe("privateBitsIn: contacts, notify services, scenes and entity IDs anywhere", () => {
  it("finds e-mail addresses under the target of a notification and in its text", () => {
    // - action: notify.smtp_mail
    //   data:
    //     target: [max.mustermann@example.de]
    //     message: "Antwort bitte an anna@mueller-family.de"
    const flow = {
      actions: [
        {
          action: "notify.smtp_mail",
          data: {
            target: ["max.mustermann@example.de"],
            message: "Antwort bitte an anna@mueller-family.de",
          },
        },
      ],
    };
    expect(found(recipeOf(flow))).toEqual(
      expect.arrayContaining([
        [PRIVATE_KIND.contact, "max.mustermann@example.de"],
        [PRIVATE_KIND.contact, "anna@mueller-family.de"],
      ]),
    );
  });

  it("finds a phone number under the target of an SMS", () => {
    // - action: notify.twilio_sms
    //   data:
    //     target: "+491701234567"
    //     message: Haustür offen
    const flow = {
      actions: [
        {
          action: "notify.twilio_sms",
          data: { target: "+491701234567", message: "Haustür offen" },
        },
      ],
    };
    const { bits } = privateBitsIn(recipeOf(flow));
    expect(bits).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: PRIVATE_KIND.contact,
          value: "+491701234567",
          where: { in: PRIVATE_IN.flow, path: "actions.0.data.target" },
        }),
      ]),
    );
  });

  it("finds chat IDs given as numbers, also under chat_id", () => {
    // - action: telegram_bot.send_message
    //   data:
    //     target: 123456789
    //     message: Waschmaschine fertig
    // - action: telegram_bot.send_photo
    //   data:
    //     chat_id: [-1001234567890]
    //     url: "{{ states.camera.haustuer.attributes.entity_picture }}"
    const flow = {
      actions: [
        {
          action: "telegram_bot.send_message",
          data: { target: 123456789, message: "Waschmaschine fertig" },
        },
        {
          action: "telegram_bot.send_photo",
          data: {
            chat_id: [-1001234567890],
            url: "{{ states.camera.haustuer.attributes.entity_picture }}",
          },
        },
      ],
    };
    expect(found(recipeOf(flow))).toEqual(
      expect.arrayContaining([
        [PRIVATE_KIND.contact, "123456789"],
        [PRIVATE_KIND.contact, "-1001234567890"],
        [PRIVATE_KIND.entity, "camera.haustuer"],
      ]),
    );
  });

  it("finds phone numbers and e-mail addresses in words", () => {
    const recipe = recipeOf(
      {},
      "Fragen an tom@example.org oder +49 170 1234567, abends 030/1234567",
    );
    expect(found(recipe)).toEqual(
      expect.arrayContaining([
        [PRIVATE_KIND.contact, "tom@example.org"],
        [PRIVATE_KIND.contact, "+49 170 1234567"],
        [PRIVATE_KIND.contact, "030/1234567"],
      ]),
    );
  });

  it("names a notify service of its own, not only a phone, and not HA's general ones", () => {
    // - action: notify.telegram_max
    // - action: notify.alexa_media_kueche
    // - action: notify.mobile_app_pixel_anna
    // - action: notify.notify
    // - action: notify.send_message
    // - action: notify.persistent_notification
    const flow = {
      actions: [
        { action: "notify.telegram_max", data: { message: "Hallo" } },
        { action: "notify.alexa_media_kueche", data: { message: "Hallo" } },
        { action: "notify.mobile_app_pixel_anna", data: { message: "Hallo" } },
        { action: "notify.notify", data: { message: "Hallo" } },
        { action: "notify.send_message", data: { message: "Hallo" } },
        { action: "notify.persistent_notification", data: { message: "Hallo" } },
      ],
    };
    expect(found(recipeOf(flow))).toEqual([
      [PRIVATE_KIND.notify, "notify.telegram_max"],
      [PRIVATE_KIND.notify, "notify.alexa_media_kueche"],
      [PRIVATE_KIND.phone, "notify.mobile_app_pixel_anna"],
    ]);
  });

  it("finds the scene of the short scene step", () => {
    // - scene: scene.abendlicht_wohnzimmer
    const flow = { actions: [{ scene: "scene.abendlicht_wohnzimmer" }] };
    expect(found(recipeOf(flow))).toEqual([[PRIVATE_KIND.entity, "scene.abendlicht_wohnzimmer"]]);
  });

  it("finds entity IDs of any domain outside entity_id, but no file names", () => {
    // - action: script.turn_on
    //   target:
    //     entity_id: script.gute_nacht
    //   data:
    //     variables:
    //       radio: input_select.radiosender
    //       fan: fan.bad_luefter
    //       tracker: device_tracker.handy_anna
    // - action: camera.snapshot
    //   data:
    //     filename: snapshot.jpg
    const flow = {
      actions: [
        {
          action: "script.turn_on",
          target: { entity_id: "script.gute_nacht" },
          data: {
            variables: {
              radio: "input_select.radiosender",
              fan: "fan.bad_luefter",
              tracker: "device_tracker.handy_anna",
            },
          },
        },
        { action: "camera.snapshot", data: { filename: "snapshot.jpg" } },
      ],
    };
    expect(found(recipeOf(flow))).toEqual([
      [PRIVATE_KIND.entity, "script.gute_nacht"],
      [PRIVATE_KIND.entity, "input_select.radiosender"],
      [PRIVATE_KIND.entity, "fan.bad_luefter"],
      [PRIVATE_KIND.entity, "device_tracker.handy_anna"],
    ]);
  });

  it("names an entity under a notification's target as an entity, not as a contact", () => {
    // - action: notify.alexa_media
    //   data:
    //     target: media_player.echo_kueche
    //     message: Essen ist fertig
    const flow = {
      actions: [
        {
          action: "notify.alexa_media",
          data: { target: "media_player.echo_kueche", message: "Essen ist fertig" },
        },
      ],
    };
    expect(found(recipeOf(flow))).toEqual([
      [PRIVATE_KIND.notify, "notify.alexa_media"],
      [PRIVATE_KIND.entity, "media_player.echo_kueche"],
    ]);
  });

  it("leaves a state trigger's 'to' and plain numbers outside data alone", () => {
    const flow = {
      triggers: [{ trigger: "state", entity_id: { "!input": "door" }, to: "on" }],
      actions: [{ delay: { seconds: 123456789 } }],
    };
    expect(found(recipeOf(flow))).toEqual([]);
  });
});

describe("contactsInText: e-mail addresses (counter-review G13)", () => {
  it("finds addresses as written, also a long name before the @ by its last 64 characters", () => {
    const long = "x".repeat(70);

    expect(contactsInText("an anna@mueller-family.de und max.m+ha@mail.example.co.uk")).toEqual([
      "anna@mueller-family.de",
      "max.m+ha@mail.example.co.uk",
    ]);
    expect(contactsInText(`${long}@example.de`)).toEqual([`${"x".repeat(64)}@example.de`]);
  });

  // Unbounded, these took quadratic time (minutes for 100 000 characters); bounded they are linear
  it.each([
    ["letters and dots without @", "a.".repeat(50_000)],
    ["one @ after a long run", `${"a".repeat(99_990)}@b`],
    ["many @ without a domain end", "a@b.".repeat(25_000)],
  ])("reads %s through", (_name, text) => {
    expect(contactsInText(text)).toEqual(expect.any(Array));
  });
});
