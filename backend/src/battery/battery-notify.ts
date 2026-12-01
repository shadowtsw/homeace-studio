import type { BatteryDevice } from "./battery.model";
import {
  NOTIFY_AGAIN_STEPS,
  type NotifyLanguage,
  type NotifyOptions,
  type NotifyTarget,
} from "./battery-notify.model";

/** Words inside the automation, in the language of the person who set it up. */
const WORDS: Record<
  NotifyLanguage,
  {
    title: string;
    /** Whether the battery is to blame for the silence, HomeAce does not know. */
    silentTitle: string;
    low: string;
    silent: string;
    /** Weak without a percentage ("battery low"), and silent: "only … left" fits neither. */
    lowMessage: string;
    silentMessage: string;
    percent: string;
    description: string;
  }
> = {
  de: {
    title: "Batterie",
    silentTitle: "Gerät still",
    low: "schwach",
    silent: "meldet sich nicht mehr",
    lowMessage: "Batterie von {device} ({area}) ist schwach",
    silentMessage: "{device} ({area}) meldet sich nicht mehr",
    percent: " %",
    description:
      "Angelegt von HomeAce Studio (Batterien). Neue Batteriegeräte trägt HomeAce hier von selbst nach. Von Hand gestartet, meldet sie sofort jedes Gerät, das gerade fällig ist.",
  },
  en: {
    title: "Battery",
    silentTitle: "Device silent",
    low: "low",
    silent: "no longer reporting",
    lowMessage: "Battery of {device} ({area}) is low",
    silentMessage: "{device} ({area}) is no longer reporting",
    percent: "%",
    description:
      "Created by HomeAce Studio (batteries). HomeAce adds new battery devices here by itself. Run by hand, it reports every device that is due right now.",
  },
  fr: {
    title: "Pile",
    silentTitle: "Appareil silencieux",
    low: "faible",
    silent: "ne se manifeste plus",
    lowMessage: "La pile de {device} ({area}) est faible",
    silentMessage: "{device} ({area}) ne se manifeste plus",
    percent: " %",
    description:
      "Créée par HomeAce Studio (piles). HomeAce y ajoute lui-même les nouveaux appareils à pile. Lancée à la main, elle signale aussitôt chaque appareil concerné.",
  },
  es: {
    title: "Batería",
    silentTitle: "Dispositivo en silencio",
    low: "baja",
    silent: "ya no da señales",
    lowMessage: "La batería de {device} ({area}) está baja",
    silentMessage: "{device} ({area}) ya no da señales",
    percent: "%",
    description:
      "Creada por HomeAce Studio (baterías). HomeAce añade aquí por sí mismo los nuevos dispositivos con batería. Iniciada a mano, avisa al momento de cada dispositivo pendiente.",
  },
  ru: {
    title: "Батарея",
    silentTitle: "Устройство молчит",
    low: "низкий заряд",
    silent: "больше не отвечает",
    lowMessage: "Низкий заряд батареи: {device} ({area})",
    silentMessage: "{device} ({area}) больше не отвечает",
    percent: "%",
    description:
      "Создано HomeAce Studio (батареи). Новые устройства с батареей HomeAce добавляет сюда сам. При ручном запуске сразу сообщает о каждом устройстве, требующем внимания.",
  },
};

/** The trigger ids HomeAce Studio owns; other triggers in the automation stay as they are. */
export const NOTIFY_TRIGGER_IDS = new Set([
  "weak",
  "low",
  "silent",
  "check",
  ...NOTIFY_AGAIN_STEPS.map((step) => `weak_${step}`),
]);

const MAX_MESSAGE_LENGTH = 200;
/** Only real entity IDs go into a template (they are code there); anything else is left out. */
const ENTITY_ID = /^[a-z_]+\.[a-z0-9_]+$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const TOKENS: Record<string, string> = {
  "{device}": "{{ battery_name }}",
  "{area}": "{{ battery_area }}",
  "{level}": "{{ battery_level }}",
  "{threshold}": "{{ battery_threshold }}",
};
/** A device without an area leaves no empty brackets behind. */
const AREA_TOKENS: Record<string, string> = {
  " ({area})": "{% if battery_area %} ({{ battery_area }}){% endif %}",
  "({area})": "{% if battery_area %}({{ battery_area }}){% endif %}",
};

/** Braces are what makes HA read text as a template: names and words never carry any. */
export function withoutBraces(text: string): string {
  return text.replace(/[{}]/g, "");
}

/**
 * The message as a template: the four placeholders become variables, every other brace is removed,
 * so nothing the user typed can run as code in HA.
 *
 * @example messageTemplate("{device} hat nur {level} {{ evil }}") // "{{ battery_name }} hat nur {{ battery_level }}  evil "
 */
export function messageTemplate(message: string): string {
  return message
    .slice(0, MAX_MESSAGE_LENGTH)
    .split(/( ?\(\{area\}\)|\{device\}|\{area\}|\{level\}|\{threshold\})/)
    .map((part) => AREA_TOKENS[part] ?? TOKENS[part] ?? withoutBraces(part))
    .join("")
    .trim();
}

/** The message as HomeAce wrote it up to 0.15.3: one text for every reason, brackets always. */
function earlierMessageTemplate(message: string): string {
  return message
    .slice(0, MAX_MESSAGE_LENGTH)
    .split(/(\{device\}|\{area\}|\{level\}|\{threshold\})/)
    .map((part) => TOKENS[part] ?? withoutBraces(part))
    .join("")
    .trim();
}

type NotifyTexts = { title: string; message: string };

/**
 * Title and message: a sentence of their own for a weak and for a silent device, the dialog's text
 * where there is a percentage (issue 15: "only no longer reporting left"). They read the variables
 * every automation of this layout has, so they also fit into an existing one.
 */
function notifyTexts(options: NotifyOptions): NotifyTexts {
  const words = WORDS[options.language];

  return {
    title: `{{ '${words.silentTitle}' if battery_level == silent_word else battery_title }}`,
    message:
      `{% if battery_level == silent_word %}${messageTemplate(words.silentMessage)}` +
      `{% elif battery_level == low_word %}${messageTemplate(words.lowMessage)}` +
      `{% else %}${messageTemplate(options.message)}{% endif %}`,
  };
}

/**
 * A name the way HA turns it into a service or entity name: without accents, lower case, words
 * joined by "_".
 *
 * @example haSlug("Tims iPhone") // "tims_iphone"
 */
export function haSlug(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * The companion app names its service after the device ("notify.mobile_app_tims_iphone"): the
 * device's own name by that slug, so the dialog can say "Tims iPhone" instead of "tims_iphone".
 */
export function phoneNamesBySlug(
  devices: { name: string | null; name_by_user: string | null }[],
): Map<string, string> {
  const names = new Map<string, string>();
  for (const device of devices) {
    if (!device.name) continue;
    names.set(haSlug(device.name), device.name_by_user ?? device.name);
  }
  return names;
}

export function isValidTime(value: string): boolean {
  return TIME.test(value);
}

/** The devices the automation covers: watched ones, all or only those used by a flow. */
export function devicesInScope(devices: BatteryDevice[], options: NotifyOptions): BatteryDevice[] {
  return devices.filter(
    (device) =>
      device.isWatched &&
      ENTITY_ID.test(device.batteryEntityId) &&
      (options.scope === "all" || device.usedBy.length > 0),
  );
}

const isBinary = (device: BatteryDevice): boolean =>
  device.batteryEntityId.startsWith("binary_sensor.");

/**
 * Devices that became silent within the last hour: the newest report of any entity (or, when all
 * are unavailable, the moment they became so) is between its silent hours and one hour more. Run
 * once an hour, this reports each device once when it goes silent, with one trigger for all of
 * them (owner 28.11.: one trigger per device made the automation unreadable with ~80 devices).
 */
const NEWLY_SILENT =
  "{% set ns = namespace(out=[]) %}" +
  "{% for e, d in battery_devices.items() %}" +
  "{% set all = expand(d.entities) | list %}" +
  "{% set reports = all | rejectattr('state', 'in', ['unavailable', 'unknown'])" +
  " | map(attribute='last_reported') | list %}" +
  "{% set since = (reports | max) if reports | count > 0 else (all | map(attribute='last_changed') | max) %}" +
  "{% if since %}{% set age = (now() - since).total_seconds() %}" +
  "{% if age >= d.silent_hours * 3600 and age < d.silent_hours * 3600 + 3600 %}" +
  "{% set ns.out = ns.out + [e] %}{% endif %}{% endif %}" +
  "{% endfor %}{{ ns.out }}";

/**
 * Marks the layout of the automation. HomeAce only brings devices and targets into an automation of
 * this layout; layouts 2 and 3 are rebuilt once from their options (name and id kept), older ones
 * stay as they are.
 */
export const NOTIFY_FORMAT = 4;
/**
 * Rebuilt from their options: 2 (0.15.0-test6, a run by hand reported nothing), 3 (up to
 * 0.15.0-preview.2, one target written into the actions).
 */
const REBUILT_FORMATS: readonly unknown[] = [2, 3];

/** The value in `battery_targets` that stands for HA's own notification. */
const PERSISTENT_TARGET = "persistent";
/** A notify service the automation may call; anything else in `battery_targets` is skipped. */
const SERVICE_TEST = "repeat.item is string and repeat.item is match('^notify\\.[a-z0-9_]+$')";

/**
 * The targets as the automation reads them (`battery_targets`): "persistent" or a notify service.
 * "All phones" becomes the phones HA has right now; HomeAce adds new phones when they appear.
 */
export function targetList({
  targets,
  phones,
}: {
  targets: NotifyTarget[];
  phones: string[];
}): string[] {
  const list = targets.flatMap((target) =>
    target.kind === "persistent"
      ? [PERSISTENT_TARGET]
      : target.kind === "allPhones"
        ? phones
        : [target.service],
  );
  return [...new Set(list)];
}

/** Weak, low or (when wanted) silent devices right now: for "einmal am Tag" and "bei jeder Prüfung". */
const DUE_DEVICES =
  "{% set ns = namespace(out=[]) %}" +
  "{% for e, d in battery_devices.items() %}" +
  "{% set reports = expand(d.entities) | rejectattr('state', 'in', ['unavailable', 'unknown'])" +
  " | map(attribute='last_reported') | list %}" +
  "{% set silent = reports | count == 0 or (now() - (reports | max)).total_seconds() > d.silent_hours * 3600 %}" +
  "{% set weak = is_state(e, 'on') if d.binary else (states(e) | float(101)) < battery_percent %}" +
  "{% if weak or (silent_wanted and silent) %}{% set ns.out = ns.out + [e] %}{% endif %}" +
  "{% endfor %}{{ ns.out }}";

/**
 * Which devices a run reports: the newly silent ones (hourly check), the one that crossed the
 * threshold, or, run by hand ("Ausführen": HA gives no trigger then), every device due right now,
 * like the daily check (owner 28.11., variant A; test6 aborted with "for_each must be a list").
 */
const DUE_NOW =
  `{% if trigger.id == 'silent' %}${NEWLY_SILENT}` +
  `{% elif trigger.entity_id is defined %}{{ [trigger.entity_id] }}` +
  `{% else %}${DUE_DEVICES}{% endif %}`;

/** The devices a run decided on, as the loop read them up to 0.15.3. */
const EARLIER_LOOP = "{{ battery_due }}";

/**
 * Of those, the ones still due right before the message. In the quiet time hours may have passed: a
 * battery changed meanwhile was reported as "no longer reporting" (BN3). A device whose state cannot
 * be read stays in: it got weak and may be empty by now.
 */
const STILL_DUE =
  "{% set ns = namespace(out=[]) %}" +
  "{% for e in battery_due %}" +
  "{% set d = battery_devices[e] %}" +
  "{% set reports = expand(d.entities) | rejectattr('state', 'in', ['unavailable', 'unknown'])" +
  " | map(attribute='last_reported') | list %}" +
  "{% set silent = reports | count == 0 or (now() - (reports | max)).total_seconds() >= d.silent_hours * 3600 %}" +
  "{% set weak = is_state(e, 'on') if d.binary else (states(e) | float(101)) < battery_percent %}" +
  "{% if weak or silent or states(e) in ['unavailable', 'unknown'] %}{% set ns.out = ns.out + [e] %}{% endif %}" +
  "{% endfor %}{{ ns.out }}";

/** True for a run by hand: HA's manual run passes a trigger without id. */
const RUN_BY_TRIGGER = { condition: "template", value_template: "{{ trigger.id is defined }}" };

const LEVEL =
  "{% set d = battery_devices[battery_entity] %}" +
  "{% if d.binary %}{{ low_word if is_state(battery_entity, 'on') else silent_word }}" +
  "{% elif (states(battery_entity) | float(101)) < battery_percent %}{{ states(battery_entity) | int(0) }}{{ percent_suffix }}" +
  "{% else %}{{ silent_word }}{% endif %}";

/**
 * One message per target in `battery_targets`: HA's own notification, or the notify service named
 * there. The service name is checked inside the automation too, so even a changed variable can only
 * ever call a notify service.
 */
function notifySteps(data: NotifyTexts): Record<string, unknown>[] {
  return [
    {
      repeat: {
        for_each: "{{ battery_targets }}",
        sequence: [
          {
            choose: [
              {
                conditions: `{{ repeat.item == '${PERSISTENT_TARGET}' }}`,
                sequence: [
                  {
                    action: "persistent_notification.create",
                    data: {
                      ...data,
                      notification_id: "homeace_battery_{{ battery_entity | replace('.', '_') }}",
                    },
                  },
                ],
              },
              {
                conditions: `{{ ${SERVICE_TEST} }}`,
                sequence: [{ action: "{{ repeat.item }}", data }],
              },
            ],
          },
        ],
      },
    },
  ];
}

export type BuildNotifyOptions = {
  name: string;
  options: NotifyOptions;
  devices: BatteryDevice[];
  /** The notify services of the phones (`notify.mobile_app_*`), for "alle Handys". */
  phones: string[];
};

/** The triggers HomeAce owns: per device, or one check at a time of day. */
export function notifyTriggers({
  options,
  devices,
}: Pick<BuildNotifyOptions, "options" | "devices">): Record<string, unknown>[] {
  const covered = devicesInScope(devices, options);
  if (options.repeat === "daily") {
    return [{ trigger: "time", at: `${options.quiet?.to ?? "09:00"}:00`, id: "check" }];
  }
  if (options.repeat === "every") {
    return [{ trigger: "time_pattern", hours: `/${options.everyHours}`, id: "check" }];
  }

  const percentIds = covered
    .filter((device) => !isBinary(device))
    .map((device) => device.batteryEntityId);
  const binaryIds = covered.filter(isBinary).map((device) => device.batteryEntityId);
  const triggers: Record<string, unknown>[] = [];
  if (percentIds.length) {
    // HA fires "below" once when the value drops under it; a new battery arms it again
    triggers.push({
      trigger: "numeric_state",
      entity_id: percentIds,
      below: options.percent,
      id: "weak",
    });
    if (options.again) {
      for (const step of NOTIFY_AGAIN_STEPS.filter((value) => value < options.percent)) {
        triggers.push({
          trigger: "numeric_state",
          entity_id: percentIds,
          below: step,
          id: `weak_${step}`,
        });
      }
    }
  }
  if (binaryIds.length)
    triggers.push({ trigger: "state", entity_id: binaryIds, to: "on", id: "low" });
  // One hourly look for devices that just went silent, instead of a trigger per device
  if (options.silent && covered.length) {
    triggers.push({ trigger: "time_pattern", minutes: 0, id: "silent" });
  }
  return triggers;
}

/** The devices as the automation's variables know them: names and areas without braces. */
export function deviceVariables(
  devices: BatteryDevice[],
  options: NotifyOptions,
): Record<string, unknown> {
  return Object.fromEntries(
    devicesInScope(devices, options).map((device) => [
      device.batteryEntityId,
      {
        name: withoutBraces(device.name),
        area: withoutBraces(device.areaName ?? ""),
        binary: isBinary(device),
        entities: device.entityIds.filter((id) => ENTITY_ID.test(id)),
        silent_hours: device.silentAfterHours,
      },
    ]),
  );
}

/**
 * The whole automation for "Bei schwacher Batterie benachrichtigen". A normal HA automation that
 * runs without HomeAce Studio; HomeAce only brings new devices into its triggers later.
 */
export function buildNotifyAutomation({
  name,
  options,
  devices,
  phones,
}: BuildNotifyOptions): Record<string, unknown> {
  const words = WORDS[options.language];
  const isEventMode = options.repeat === "once";
  const quiet = options.quiet;
  const quietCondition = quiet
    ? { condition: "time", after: `${quiet.from}:00`, before: `${quiet.to}:00` }
    : null;
  const perDevice = [
    {
      variables: {
        battery_name: "{{ battery_devices[battery_entity].name }}",
        battery_area: "{{ battery_devices[battery_entity].area }}",
        battery_level: LEVEL,
      },
    },
    ...notifySteps(notifyTexts(options)),
  ];

  const reportEach = (forEach: string): Record<string, unknown> => ({
    repeat: {
      for_each: forEach,
      sequence: [{ variables: { battery_entity: "{{ repeat.item }}" } }, ...perDevice],
    },
  });

  const actions: Record<string, unknown>[] = isEventMode
    ? [
        // Decided before any waiting: the device that crossed the threshold, or the newly silent
        { variables: { battery_due: DUE_NOW } },
        // Quiet time: wait until it is over, then report (a restart of HA at night loses it); a
        // run by hand reports at once
        ...(quietCondition && quiet
          ? [
              {
                if: [quietCondition, RUN_BY_TRIGGER],
                then: [
                  {
                    wait_for_trigger: [{ trigger: "time", at: `${quiet.to}:00` }],
                    timeout: "12:00:00",
                    continue_on_timeout: true,
                  },
                ],
              },
            ]
          : []),
        reportEach(STILL_DUE),
      ]
    : [reportEach(DUE_DEVICES)];

  return {
    alias: name,
    description: words.description,
    mode: "queued",
    max: 50,
    variables: {
      homeace_format: NOTIFY_FORMAT,
      battery_devices: deviceVariables(devices, options),
      battery_targets: targetList({ targets: options.targets, phones }),
      battery_percent: options.percent,
      battery_threshold: `${options.percent}${words.percent}`,
      battery_title: words.title,
      low_word: words.low,
      silent_word: words.silent,
      percent_suffix: words.percent,
      silent_wanted: options.silent,
    },
    triggers: notifyTriggers({ options, devices }),
    conditions:
      !isEventMode && quietCondition ? [{ condition: "not", conditions: [quietCondition] }] : [],
    actions,
  };
}

/**
 * The same steps with the title, message and loop of now, wherever exactly those stand that HomeAce
 * wrote up to 0.15.3. What the user changed stays, and so does everything else.
 */
function withCurrentParts(value: unknown, options: NotifyOptions): unknown {
  const current = notifyTexts(options);
  const parts = new Map([
    ["title", { earlier: "{{ battery_title }}", now: current.title }],
    ["message", { earlier: earlierMessageTemplate(options.message), now: current.message }],
    ["for_each", { earlier: EARLIER_LOOP, now: STILL_DUE }],
  ]);
  const swap = (item: unknown, key: string): unknown => {
    const part = parts.get(key);
    if (part && item === part.earlier) return part.now;
    if (Array.isArray(item)) return item.map((entry: unknown) => swap(entry, ""));
    if (typeof item !== "object" || item === null) return item;

    return Object.fromEntries(
      Object.entries(item).map(([name, entry]: [string, unknown]) => [name, swap(entry, name)]),
    );
  };

  return swap(value, "");
}

/**
 * Brings the current devices and targets into an existing automation: only HomeAce's own triggers,
 * the device list, the target list and HomeAce's own words and loop change; everything else the user
 * changed in HA stays. Null when nothing has to change, or when the automation has an unknown layout.
 */
export function refreshNotifyAutomation({
  config,
  options,
  devices,
  phones,
}: {
  config: Record<string, unknown>;
  options: NotifyOptions;
  devices: BatteryDevice[];
  /** For "alle Handys": the phones HA has right now. */
  phones: string[];
}): Record<string, unknown> | null {
  const variables =
    typeof config.variables === "object" && config.variables !== null
      ? (config.variables as Record<string, unknown>)
      : {};
  // Layouts 2 and 3 do not fit (no run by hand / one target in the actions): rebuilt once from the
  // options, name and id kept
  if (REBUILT_FORMATS.includes(variables.homeace_format)) {
    const name = typeof config.alias === "string" ? config.alias : "";
    const rebuilt = buildNotifyAutomation({ name, options, devices, phones });
    return config.id === undefined ? rebuilt : { ...rebuilt, id: config.id };
  }
  if (variables.homeace_format !== NOTIFY_FORMAT) return null;

  const current = Array.isArray(config.triggers)
    ? (config.triggers as Record<string, unknown>[])
    : [];
  const own = current.filter((trigger) => NOTIFY_TRIGGER_IDS.has(String(trigger.id)));
  const others = current.filter((trigger) => !NOTIFY_TRIGGER_IDS.has(String(trigger.id)));
  const triggers = [...notifyTriggers({ options, devices }), ...others];
  const actions = withCurrentParts(config.actions, options);
  const nextVariables = {
    ...variables,
    battery_devices: deviceVariables(devices, options),
    battery_targets: targetList({ targets: options.targets, phones }),
  };

  const isSame =
    JSON.stringify(own) === JSON.stringify(notifyTriggers({ options, devices })) &&
    JSON.stringify(variables.battery_devices) === JSON.stringify(nextVariables.battery_devices) &&
    JSON.stringify(variables.battery_targets) === JSON.stringify(nextVariables.battery_targets) &&
    JSON.stringify(config.actions) === JSON.stringify(actions);
  if (isSame) return null;

  const next = { ...config, triggers, variables: nextVariables };
  return config.actions === undefined ? next : { ...next, actions };
}
