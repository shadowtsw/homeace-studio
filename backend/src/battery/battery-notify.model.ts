/** Languages the words inside the automation (title, "schwach", "still") come in. */
export const NOTIFY_LANGUAGES = ["de", "en", "fr", "es", "ru"] as const;
export type NotifyLanguage = (typeof NOTIFY_LANGUAGES)[number];

/** How often a device is reported (owner's choice in the dummy, Stand 7). */
export const NOTIFY_REPEAT = { once: "once", daily: "daily", every: "every" } as const;
export type NotifyRepeat = (typeof NOTIFY_REPEAT)[keyof typeof NOTIFY_REPEAT];

/** For "bei jeder Prüfung": every this many hours. */
export const NOTIFY_EVERY_HOURS = [1, 3, 6, 12] as const;

/** Lower steps a once-reported device is reported at again ("erneut bei 10 % und 5 %"). */
export const NOTIFY_AGAIN_STEPS = [10, 5] as const;

/**
 * Where messages go. Only services HA offers right now are accepted (allow-list), checked when the
 * automation is created and when its targets change; never a service the request names freely.
 */
export type NotifyTarget =
  { kind: "service"; service: string } | { kind: "allPhones" } | { kind: "persistent" };

export type NotifyQuiet = { from: string; to: string };

/** Targets one notification may have. */
export const MAX_NOTIFY_TARGETS = 10;
/** The services of phones with HA's companion app. */
export const PHONE_SERVICE_PREFIX = "notify.mobile_app_";

/** What the dialog sets; kept in the overlay to bring new devices into the automation later. */
export type NotifyOptions = {
  percent: number;
  /** "all": every device with a battery, also new ones; "used": only those used by a flow. */
  scope: "all" | "used";
  /** One or more (0.15.0-preview.3); "all phones" covers each single phone, so those are left out. */
  targets: NotifyTarget[];
  /** With the placeholders {device} {area} {level} {threshold}; anything else in braces is removed. */
  message: string;
  /** Also report devices that stopped reporting. */
  silent: boolean;
  repeat: NotifyRepeat;
  everyHours: number;
  /** "once" only: report again at 10 % and 5 % (the steps below the threshold). */
  again: boolean;
  quiet: NotifyQuiet | null;
  language: NotifyLanguage;
};

/** The automation HomeAce Studio made, remembered to keep it up to date and notice its deletion. */
export type NotifyRecord = {
  /** HA's config id of the automation (stays when the entity ID is renamed). */
  key: string;
  entityId: string;
  options: NotifyOptions;
};

/** A notification service as the dialog offers it. */
export type NotifyChoice = { target: NotifyTarget; label: string };

export type NotifyStatus = {
  /** The automation HomeAce made and still finds in HA; null when there is none. */
  automation: {
    entityId: string;
    name: string;
    isOn: boolean;
    /** What it was made with; the view counts the devices a run by hand would report. */
    options: NotifyOptions;
  } | null;
  /** It was there and is gone now (deleted in HA): the view says so once. */
  wasDeleted: boolean;
  choices: NotifyChoice[];
};
