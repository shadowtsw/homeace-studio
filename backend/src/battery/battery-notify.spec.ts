import type { BatteryDevice } from "./battery.model";
import {
  buildNotifyAutomation,
  haSlug,
  messageTemplate,
  phoneNamesBySlug,
  refreshNotifyAutomation,
  withoutBraces,
} from "./battery-notify";
import {
  normalizeNotifyOptions,
  normalizeNotifyRecord,
  withCurrentEntityId,
} from "./battery-notify-options";
import type { NotifyOptions } from "./battery-notify.model";

function device(id: string, extra: Partial<BatteryDevice> = {}): BatteryDevice {
  return {
    deviceId: id,
    name: `Gerät ${id}`,
    areaId: null,
    areaName: "Flur",
    categoryPath: null,
    manufacturer: null,
    model: null,
    kind: "sensor",
    deviceType: "motion",
    labels: [],
    batteryEntityId: `sensor.${id}_battery`,
    entityIds: [`binary_sensor.${id}_motion`, `sensor.${id}_battery`],
    percent: 50,
    reportsLow: null,
    lastReportedAt: null,
    unavailableSince: null,
    silentAfterHours: 72,
    silentRule: null,
    isSilent: false,
    isWeak: false,
    batteryType: null,
    usedBy: [],
    isPhone: false,
    isWatched: true,
    ...extra,
  };
}

const OPTIONS: NotifyOptions = {
  percent: 30,
  scope: "all",
  targets: [{ kind: "service", service: "notify.mobile_app_pixel_8" }],
  message: "Batterie von {device} ({area}) nur noch {level}",
  silent: true,
  repeat: "once",
  everyHours: 6,
  again: true,
  quiet: { from: "22:00", to: "07:00" },
  language: "de",
};

const DEVICES = [
  device("a"),
  device("b", { usedBy: [{ entityId: "automation.x", name: "X", kind: "automation" }] }),
  device("smoke", {
    batteryEntityId: "binary_sensor.smoke_battery",
    entityIds: ["binary_sensor.smoke_battery"],
  }),
];

type Config = {
  triggers: Record<string, unknown>[];
  actions: Record<string, unknown>[];
  conditions: unknown[];
  variables: Record<string, unknown>;
};
const build = (options: Partial<NotifyOptions> = {}, devices = DEVICES): Config =>
  buildNotifyAutomation({
    name: "Batterie unter 30 % melden",
    options: { ...OPTIONS, ...options },
    devices,
    phones: ["notify.mobile_app_pixel_8", "notify.mobile_app_iphone"],
  }) as unknown as Config;

describe("messageTemplate", () => {
  it("turns the placeholders into variables and drops every other brace", () => {
    expect(messageTemplate("{device} hat {level} (unter {threshold}) in {area}")).toBe(
      "{{ battery_name }} hat {{ battery_level }} (unter {{ battery_threshold }}) in {{ battery_area }}",
    );
    // A device without an area: no empty brackets, and no second space in their place
    expect(messageTemplate("Batterie von {device} ({area}) leer")).toBe(
      "Batterie von {{ battery_name }}{% if battery_area %} ({{ battery_area }}){% endif %} leer",
    );
    expect(messageTemplate("({area}) {device}")).toBe(
      "{% if battery_area %}({{ battery_area }}){% endif %} {{ battery_name }}",
    );
    expect(messageTemplate("{{ states('lock.door') }} {% raw %} {#x#} {Gerät}")).toBe(
      "states('lock.door')  % raw % #x# Gerät",
    );
  });

  it("keeps at most 200 characters", () => {
    expect(messageTemplate("x".repeat(300))).toHaveLength(200);
  });
});

describe("phone names", () => {
  it("slugs names the way HA does", () => {
    expect(haSlug("Tims iPhone")).toBe("tims_iphone");
    expect(haSlug("Jörg's Pixel 8!")).toBe("jorg_s_pixel_8");
  });

  it("finds the device behind a companion app service, with the user's own name first", () => {
    const names = phoneNamesBySlug([
      { name: "Tims iPhone", name_by_user: null },
      { name: "Pixel 8", name_by_user: "Annas Handy" },
      { name: null, name_by_user: "ohne" },
    ]);
    expect(names.get("tims_iphone")).toBe("Tims iPhone");
    expect(names.get("pixel_8")).toBe("Annas Handy");
    expect(names.size).toBe(2);
  });
});

describe("buildNotifyAutomation", () => {
  it("reports each device once below the threshold, again at 10 % and 5 %, low and silent ones", () => {
    const { triggers, actions, variables } = build();
    expect(triggers.map((trigger) => trigger.id)).toEqual([
      "weak",
      "weak_10",
      "weak_5",
      "low",
      "silent",
    ]);
    expect(triggers[0]).toEqual({
      trigger: "numeric_state",
      entity_id: ["sensor.a_battery", "sensor.b_battery"],
      below: 30,
      id: "weak",
    });
    expect(triggers[3]).toEqual({
      trigger: "state",
      entity_id: ["binary_sensor.smoke_battery"],
      to: "on",
      id: "low",
    });
    // Silent: one look per hour for all devices, each reported in the hour it goes silent
    expect(triggers[4]).toEqual({ trigger: "time_pattern", minutes: 0, id: "silent" });
    const due = String((actions[0]?.variables as Record<string, unknown>).battery_due);
    expect(due).toContain("{% if trigger.id == 'silent' %}");
    expect(due).toContain("age < d.silent_hours * 3600 + 3600");
    expect(due).toContain("{{ [trigger.entity_id] }}");
    // Once more right before the message: the quiet time may have passed in between (BN3)
    const { repeat } = actions.at(-1) as { repeat: { for_each: string } };
    expect(repeat.for_each).toContain("{% for e in battery_due %}");
    expect(repeat.for_each).toContain(
      "{% if weak or silent or states(e) in ['unavailable', 'unknown'] %}",
    );
    expect(variables.homeace_format).toBe(4);
    expect(variables.battery_targets).toEqual(["notify.mobile_app_pixel_8"]);
    // Run by hand (no trigger): every device due right now, like the daily check
    expect(due).toContain("{% elif trigger.entity_id is defined %}");
    expect(due).toContain("silent_wanted and silent");
  });

  it("leaves devices out that are not watched", () => {
    const { triggers } = build({ silent: false, again: false }, [
      device("a"),
      device("phone", { isWatched: false }),
    ]);
    expect(triggers).toEqual([
      { trigger: "numeric_state", entity_id: ["sensor.a_battery"], below: 30, id: "weak" },
    ]);
  });

  it("covers only devices used by a flow when asked", () => {
    const { triggers } = build({ scope: "used", silent: false, again: false });
    expect(triggers).toEqual([
      { trigger: "numeric_state", entity_id: ["sensor.b_battery"], below: 30, id: "weak" },
    ]);
  });

  it("checks at a time of day or every few hours instead, outside the quiet time", () => {
    const daily = build({ repeat: "daily" });
    expect(daily.triggers).toEqual([{ trigger: "time", at: "07:00:00", id: "check" }]);
    expect(daily.conditions).toEqual([
      {
        condition: "not",
        conditions: [{ condition: "time", after: "22:00:00", before: "07:00:00" }],
      },
    ]);
    expect(build({ repeat: "every", everyHours: 3, quiet: null }).triggers).toEqual([
      { trigger: "time_pattern", hours: "/3", id: "check" },
    ]);
  });

  it("waits for the end of the quiet time before reporting", () => {
    const { actions } = build();
    expect(actions[1]).toMatchObject({
      if: [
        { condition: "time", after: "22:00:00", before: "07:00:00" },
        // A run by hand reports at once
        { condition: "template", value_template: "{{ trigger.id is defined }}" },
      ],
      then: [
        { wait_for_trigger: [{ trigger: "time", at: "07:00:00" }], continue_on_timeout: true },
      ],
    });
  });

  it("sends one message per target: every phone for 'alle Handys', HA's own notification", () => {
    const targets = (list: NotifyOptions["targets"]): unknown =>
      build({ targets: list }).variables.battery_targets;
    expect(targets([{ kind: "allPhones" }])).toEqual([
      "notify.mobile_app_pixel_8",
      "notify.mobile_app_iphone",
    ]);
    expect(
      targets([{ kind: "persistent" }, { kind: "service", service: "notify.mobile_app_iphone" }]),
    ).toEqual(["persistent", "notify.mobile_app_iphone"]);
    // a phone also covered by "alle Handys" gets one message
    expect(
      targets([{ kind: "service", service: "notify.mobile_app_iphone" }, { kind: "allPhones" }]),
    ).toEqual(["notify.mobile_app_iphone", "notify.mobile_app_pixel_8"]);
  });

  it("calls only HA's notification or a notify service, also when the variable was changed", () => {
    const perDevice = (build().actions.at(-1)?.repeat as { sequence: Record<string, unknown>[] })
      .sequence;
    const send = perDevice.at(-1) as { repeat: { for_each: string; sequence: unknown[] } };
    expect(send.repeat.for_each).toBe("{{ battery_targets }}");
    const choose = (send.repeat.sequence[0] as { choose: Record<string, unknown>[] }).choose;
    expect(choose[0]).toMatchObject({
      conditions: "{{ repeat.item == 'persistent' }}",
      sequence: [{ action: "persistent_notification.create" }],
    });
    expect(choose[1]).toMatchObject({
      conditions: "{{ repeat.item is string and repeat.item is match('^notify\\.[a-z0-9_]+$') }}",
      sequence: [{ action: "{{ repeat.item }}" }],
    });
    expect(choose).toHaveLength(2);
  });

  it("keeps names without braces in its variables", () => {
    const { variables } = build({}, [device("x", { name: "Flur {{ 1 + 1 }}" })]);
    expect(variables.battery_devices).toEqual({
      "sensor.x_battery": {
        name: "Flur  1 + 1 ",
        area: "Flur",
        binary: false,
        entities: ["binary_sensor.x_motion", "sensor.x_battery"],
        silent_hours: 72,
      },
    });
    expect(withoutBraces("{a}")).toBe("a");
  });

  it("leaves out entity IDs that do not look like one", () => {
    const strange = device("y", { batteryEntityId: "sensor.y_battery'] + states" });
    expect(build({ silent: false, again: false }, [strange]).triggers).toEqual([]);
  });
});

/** Every step of an automation that sends something. */
function sendSteps(value: unknown): { title: string; message: string }[] {
  if (Array.isArray(value)) return value.flatMap(sendSteps);
  if (typeof value !== "object" || value === null) return [];
  const { data } = value as { data?: { title: string; message: string } };
  return [...(data?.message ? [data] : []), ...Object.values(value).flatMap(sendSteps)];
}

describe("the words of the message (issue 15)", () => {
  it("has a sentence of its own for a weak and for a silent device; the dialog's text is for a percentage", () => {
    const [first, second] = sendSteps(build().actions);
    expect(first?.message).toBe(
      "{% if battery_level == silent_word %}" +
        "{{ battery_name }}{% if battery_area %} ({{ battery_area }}){% endif %} meldet sich nicht mehr" +
        "{% elif battery_level == low_word %}" +
        "Batterie von {{ battery_name }}{% if battery_area %} ({{ battery_area }}){% endif %} ist schwach" +
        "{% else %}" +
        "Batterie von {{ battery_name }}{% if battery_area %} ({{ battery_area }}){% endif %} nur noch {{ battery_level }}" +
        "{% endif %}",
    );
    expect(first?.title).toBe(
      "{{ 'Gerät still' if battery_level == silent_word else battery_title }}",
    );
    expect(second).toMatchObject({ title: first?.title, message: first?.message });
  });

  it.each(["de", "en", "fr", "es", "ru"] as const)("is complete in %s", (language) => {
    const [step] = sendSteps(build({ language, message: "{device}: {level}" }).actions);
    const parts = String(step?.message).split(/\{% (?:if battery_level|elif|else|endif)[^%]*%\}/);
    const sentences = parts.map((part) => part.trim()).filter(Boolean);
    expect(sentences.length).toBeGreaterThanOrEqual(3);
    expect(String(step?.message)).toContain("{{ battery_name }}: {{ battery_level }}");
    expect(String(step?.title)).toMatch(
      /^\{\{ '[^'{}]+' if battery_level == silent_word else battery_title \}\}$/,
    );
  });
});

describe("refreshNotifyAutomation", () => {
  it("brings new devices into its own triggers and keeps the user's changes", () => {
    const config = build({ silent: false, again: false }, [device("a")]) as unknown as Record<
      string,
      unknown
    >;
    const edited = {
      ...config,
      triggers: [
        ...(config.triggers as unknown[]),
        { trigger: "state", entity_id: "input_boolean.x", id: "mine" },
      ],
      actions: [{ action: "notify.notify", data: { message: "own text" } }],
    };

    const next = refreshNotifyAutomation({
      config: edited,
      options: { ...OPTIONS, silent: false, again: false },
      devices: [device("a"), device("c")],
      phones: [],
    });

    expect(next?.triggers).toEqual([
      {
        trigger: "numeric_state",
        entity_id: ["sensor.a_battery", "sensor.c_battery"],
        below: 30,
        id: "weak",
      },
      { trigger: "state", entity_id: "input_boolean.x", id: "mine" },
    ]);
    expect(next?.actions).toEqual(edited.actions);
    expect(
      refreshNotifyAutomation({
        config: next ?? {},
        options: { ...OPTIONS, silent: false, again: false },
        devices: [device("a"), device("c")],
        phones: [],
      }),
    ).toBeNull();
  });

  it("swaps the parts of 0.15.3, where they still stand as HomeAce wrote them", () => {
    const now = build({}, [device("a")]) as unknown as Record<string, unknown>;
    const [step] = sendSteps(now.actions);
    const earlier = {
      title: "{{ battery_title }}",
      message: "Batterie von {{ battery_name }} ({{ battery_area }}) nur noch {{ battery_level }}",
    };
    const { repeat } = (now.actions as { repeat: { for_each: string } }[]).at(-1)!;
    const written = JSON.parse(
      JSON.stringify(now)
        .split(JSON.stringify(step?.title))
        .join(JSON.stringify(earlier.title))
        .split(JSON.stringify(step?.message))
        .join(JSON.stringify(earlier.message))
        .split(JSON.stringify(repeat.for_each))
        .join(JSON.stringify("{{ battery_due }}")),
    ) as Record<string, unknown>;
    expect(sendSteps(written.actions)[0]).toMatchObject(earlier);
    expect(JSON.stringify(written)).toContain('"for_each":"{{ battery_due }}"');
    const refresh = (config: Record<string, unknown>) =>
      refreshNotifyAutomation({ config, options: OPTIONS, devices: [device("a")], phones: [] });

    // Only these three parts change, at every place they stand, and only once
    const next = refresh({ ...written, id: "1700000", alias: "Meine Batterien" });
    expect(next).toEqual({ ...now, id: "1700000", alias: "Meine Batterien" });
    expect(Object.keys(next ?? {})).toEqual([...Object.keys(now), "id"]);
    expect(refresh(next ?? {})).toBeNull();

    // A text of the user's own stays, also next to one of HomeAce's
    const own = JSON.parse(
      JSON.stringify(written).split(JSON.stringify(earlier.message)).join('"Bitte wechseln!"'),
    ) as Record<string, unknown>;
    expect(sendSteps(refresh(own)?.actions)[0]).toMatchObject({
      title: step?.title,
      message: "Bitte wechseln!",
    });
    const ownTitle = JSON.parse(
      JSON.stringify(written).split(JSON.stringify(earlier.title)).join('"Achtung"'),
    ) as Record<string, unknown>;
    expect(sendSteps(refresh(ownTitle)?.actions)[0]).toMatchObject({
      title: "Achtung",
      message: step?.message,
    });
    const both = JSON.parse(
      JSON.stringify(own).split(JSON.stringify(earlier.title)).join('"Achtung"'),
    ) as Record<string, unknown>;
    const ownLoop = JSON.parse(
      JSON.stringify(both)
        .split(JSON.stringify("{{ battery_due }}"))
        .join(JSON.stringify("{{ battery_due | sort }}")),
    ) as Record<string, unknown>;
    expect(JSON.stringify(refresh(both)?.actions)).toContain("{% for e in battery_due %}");
    expect(refresh(ownLoop)).toBeNull();
  });

  it("brings new phones into 'alle Handys' and keeps the rest", () => {
    const options = {
      ...OPTIONS,
      silent: false,
      again: false,
      targets: [{ kind: "allPhones" as const }],
    };
    const config = buildNotifyAutomation({
      name: "x",
      options,
      devices: [device("a")],
      phones: ["notify.mobile_app_pixel_8"],
    });
    const next = refreshNotifyAutomation({
      config,
      options,
      devices: [device("a")],
      phones: ["notify.mobile_app_pixel_8", "notify.mobile_app_ipad"],
    });
    expect(next?.variables).toMatchObject({
      battery_targets: ["notify.mobile_app_pixel_8", "notify.mobile_app_ipad"],
    });
    expect(next?.actions).toEqual(config.actions);
  });

  it("leaves an automation of an unknown layout as it is", () => {
    const config = build({ silent: false, again: false }, [device("a")]) as unknown as Record<
      string,
      unknown
    >;
    const old = { ...config, variables: { battery_devices: {} } };
    expect(
      refreshNotifyAutomation({
        config: old,
        options: OPTIONS,
        devices: [device("a")],
        phones: [],
      }),
    ).toBeNull();
  });
});

describe.each([2, 3])("an automation of layout %i", (format) => {
  it("is rebuilt once from its options, keeping its name and id", () => {
    const built = build({}, [device("a")]) as unknown as Record<string, unknown>;
    const old = {
      ...built,
      id: "1700000",
      alias: "Meine Batterien",
      variables: { ...(built.variables as object), homeace_format: format },
      actions: [{ variables: { battery_due: "{{ [trigger.entity_id] }}" } }],
    };
    const next = refreshNotifyAutomation({
      config: old,
      options: OPTIONS,
      devices: [device("a")],
      phones: [],
    });
    expect(next).toMatchObject({
      id: "1700000",
      alias: "Meine Batterien",
      variables: { homeace_format: 4, battery_targets: ["notify.mobile_app_pixel_8"] },
    });
    expect(JSON.stringify(next?.actions)).toContain("trigger.entity_id is defined");
  });
});

describe("normalizeNotifyOptions", () => {
  it("accepts valid options and refuses anything off", () => {
    expect(normalizeNotifyOptions(OPTIONS)).toEqual(OPTIONS);
    expect(normalizeNotifyOptions({ ...OPTIONS, percent: 95 })).toBeNull();
    expect(
      normalizeNotifyOptions({
        ...OPTIONS,
        targets: [{ kind: "service", service: "lock.unlock" }],
      }),
    ).toBeNull();
    expect(normalizeNotifyOptions({ ...OPTIONS, targets: [] })).toBeNull();
    expect(
      normalizeNotifyOptions({ ...OPTIONS, quiet: { from: "25:00", to: "07:00" } }),
    ).toBeNull();
    expect(normalizeNotifyOptions({ ...OPTIONS, repeat: "hourly" })).toBeNull();
    expect(normalizeNotifyOptions({ ...OPTIONS, language: "it" })).toBeNull();
  });

  it("cleans the target list: known ones, each once, at most ten, 'alle Handys' covers the phones", () => {
    const rest: Record<string, unknown> = { ...OPTIONS };
    delete rest.targets;
    // stored before 0.15.0-preview.3: one target
    expect(normalizeNotifyOptions({ ...rest, target: { kind: "persistent" } })?.targets).toEqual([
      { kind: "persistent" },
    ]);
    const pixel = { kind: "service", service: "notify.mobile_app_pixel_8" };
    expect(
      normalizeNotifyOptions({
        ...OPTIONS,
        targets: [
          pixel,
          pixel,
          { kind: "allPhones" },
          { kind: "service", service: "notify.telegram" },
        ],
      })?.targets,
    ).toEqual([{ kind: "allPhones" }, { kind: "service", service: "notify.telegram" }]);
    const many = Array.from({ length: 15 }, (_, index) => ({
      kind: "service",
      service: `notify.service_${index}`,
    }));
    expect(normalizeNotifyOptions({ ...OPTIONS, targets: many })?.targets).toHaveLength(10);
  });

  it("reads a stored record only when key and entity ID look right", () => {
    expect(
      normalizeNotifyRecord({ key: "1700000", entityId: "automation.batterie", options: OPTIONS }),
    ).toEqual({
      key: "1700000",
      entityId: "automation.batterie",
      options: OPTIONS,
    });
    expect(
      normalizeNotifyRecord({ key: "../x", entityId: "automation.batterie", options: OPTIONS }),
    ).toBeNull();
    expect(normalizeNotifyRecord({ key: "1", entityId: "script.x", options: OPTIONS })).toBeNull();
  });

  it("follows a renamed entity ID through the automation's config id", () => {
    const record = { key: "1700000", entityId: "automation.batterie", options: OPTIONS };
    const registry = [
      { entity_id: "automation.batterien_melden", platform: "automation", unique_id: "1700000" },
      { entity_id: "automation.batterie", platform: "automation", unique_id: "other" },
    ];

    expect(withCurrentEntityId({ record, registry }).entityId).toBe("automation.batterien_melden");
    // Not (yet) in the registry, or only a look-alike of another platform: the stored ID stays
    expect(withCurrentEntityId({ record, registry: [] })).toBe(record);
    expect(
      withCurrentEntityId({
        record,
        registry: [{ entity_id: "automation.x", platform: "template", unique_id: "1700000" }],
      }),
    ).toBe(record);
  });
});
