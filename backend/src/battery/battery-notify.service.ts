import {
  BadRequestException,
  Inject,
  NotFoundException,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { asyncScheduler, throttleTime, type Subscription } from "rxjs";

import { apiError } from "src/common/api/api-response";
import { logError } from "src/common/utils/log-text";
import { MESSAGE_ID } from "src/messages/message-ids";
import { VersionsService } from "src/versions/versions.service";
import { EDITOR_REPOSITORY } from "../editor/editor.constants";
import { FlowsService } from "../editor/flows.service";
import type { EditorRepository } from "../editor/repositories/editor.repository";
import type { HaServices } from "../editor/catalog.mapper";
import { EntriesService } from "../entries/entries.service";
import { HaConnectionService } from "../ha/ha-connection.service";
import { HA_COMMAND } from "../ha/ha.constants";
import type { HaLabel } from "../ha/ha.types";
import { LiveService } from "../live/live.service";
import { OVERLAY_REPOSITORY } from "../overlay/overlay.constants";
import type { OverlayRepository } from "../overlay/repositories/overlay.repository";
import { HomeSnapshotService } from "../snapshot/home-snapshot.service";
import { NOTIFY_REFRESH_GAP_MS } from "./battery.constants";
import { buildNotifyAutomation, phoneNamesBySlug, refreshNotifyAutomation } from "./battery-notify";
import {
  normalizeNotifyOptions,
  normalizeNotifyRecord,
  targetsOf,
  withCurrentEntityId,
} from "./battery-notify-options";
import type {
  NotifyChoice,
  NotifyLanguage,
  NotifyOptions,
  NotifyRecord,
  NotifyStatus,
  NotifyTarget,
} from "./battery-notify.model";
import { BatteryService } from "./battery.service";

const NOTIFY_DOMAIN = "notify";
const PHONE_PREFIX = "mobile_app_";
/** Not a channel of its own: the default service and HA's built-in helpers. */
const SKIPPED_SERVICES = new Set(["notify", "persistent_notification", "send_message"]);
const LABEL_NAME: Record<NotifyLanguage, string> = {
  de: "Batterie",
  en: "Battery",
  fr: "Pile",
  es: "Batería",
  ru: "Батарея",
};

export type CreateNotifyInput = {
  name: string;
  categoryPath: string | null;
  options: unknown;
};

/**
 * "Bei schwacher Batterie benachrichtigen": a normal HA automation HomeAce Studio makes once and
 * then keeps up to date with new battery devices; it notices when it was deleted in HA.
 */
@Injectable()
export class BatteryNotifyService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BatteryNotifyService.name);
  private subscription: Subscription | null = null;
  private isRefreshing = false;
  /** Asked again while a refresh was running. */
  private isRefreshDue = false;

  constructor(
    private readonly battery: BatteryService,
    private readonly flows: FlowsService,
    private readonly entries: EntriesService,
    private readonly snapshots: HomeSnapshotService,
    private readonly ha: HaConnectionService,
    private readonly live: LiveService,
    @Inject(EDITOR_REPOSITORY) private readonly editor: EditorRepository,
    @Inject(OVERLAY_REPOSITORY) private readonly overlay: OverlayRepository,
    private readonly versions: VersionsService,
  ) {}

  onModuleInit(): void {
    // New devices, renames, a deletion in HA: all arrive as live changes. At most once a minute
    // (the first at once, the last of a busy minute at its end): each look reads the whole home.
    this.subscription = this.live.changes$
      .pipe(throttleTime(NOTIFY_REFRESH_GAP_MS, asyncScheduler, { leading: true, trailing: true }))
      .subscribe(() => void this.refresh());
  }

  onModuleDestroy(): void {
    this.subscription?.unsubscribe();
  }

  /** Services HA offers for messages, and HA's own notification. */
  async choices(): Promise<{ choices: NotifyChoice[]; phones: string[] }> {
    const [services, snapshot] = await Promise.all([
      this.ha.call<HaServices>({ type: HA_COMMAND.getServices }),
      this.snapshots.get(),
    ]);
    const names = Object.keys(services[NOTIFY_DOMAIN] ?? {}).sort();
    const phones = names
      .filter((name) => name.startsWith(PHONE_PREFIX))
      .map((name) => `notify.${name}`);
    const others = names.filter(
      (name) => !name.startsWith(PHONE_PREFIX) && !SKIPPED_SERVICES.has(name),
    );
    const phoneNames = phoneNamesBySlug(snapshot.devices);

    const choices: NotifyChoice[] = [
      ...phones.map((service) => {
        const slug = service.slice(`notify.${PHONE_PREFIX}`.length);
        return {
          target: { kind: "service" as const, service },
          label: phoneNames.get(slug) ?? slug,
        };
      }),
      ...(phones.length > 1 ? [{ target: { kind: "allPhones" as const }, label: "" }] : []),
      ...others.map((name) => ({
        target: { kind: "service" as const, service: `notify.${name}` },
        label: name,
      })),
      ...(names.includes("notify")
        ? [{ target: { kind: "service" as const, service: "notify.notify" }, label: "notify" }]
        : []),
      { target: { kind: "persistent" as const }, label: "" },
    ];
    return { choices, phones };
  }

  async status(): Promise<NotifyStatus> {
    const [overlay, { choices }] = await Promise.all([this.overlay.read(), this.choices()]);
    const record = normalizeNotifyRecord(overlay.batteryNotify);
    const wasDeleted = overlay.batteryNotifyDeleted === true;
    if (wasDeleted) {
      // Said once: the view shows it, then it is gone
      await this.overlay.update((current) => ({ ...current, batteryNotifyDeleted: false }));
    }
    if (!record) return { automation: null, wasDeleted, choices };

    const stored = await this.editor.loadStoredConfig({ kind: "automation", key: record.key });
    if (!stored) {
      await this.forget();
      return { automation: null, wasDeleted: true, choices };
    }

    const snapshot = await this.snapshots.get();
    // Renamed since it was made: the jump and "Ausführen" need the entity ID it has now
    const { entityId } = withCurrentEntityId({ record, registry: snapshot.registry });
    const entry = snapshot.entries.find((item) => item.entityId === entityId);
    return {
      automation: {
        entityId,
        name: entry?.name ?? (typeof stored.alias === "string" ? stored.alias : record.entityId),
        isOn: entry ? entry.state === "on" : true,
        options: record.options,
      },
      wasDeleted: false,
      choices,
    };
  }

  /**
   * Makes the automation in HA, in the chosen folder with the label "Batterie", and remembers it.
   *
   * @throws BadRequestException `BATTERY_NOTIFY_INVALID` for options outside the rules,
   *   `BATTERY_NOTIFY_TARGET_UNKNOWN` for a service HA does not offer right now.
   */
  async create(input: CreateNotifyInput): Promise<{ entityId: string }> {
    const options = normalizeNotifyOptions(input.options);
    if (!options)
      throw new BadRequestException(apiError({ message: MESSAGE_ID.batteryNotifyInvalid }));

    const { choices, phones } = await this.choices();
    if (!options.targets.every((target) => isOffered(target, choices))) {
      throw new BadRequestException(apiError({ message: MESSAGE_ID.batteryNotifyTargetUnknown }));
    }

    const { devices } = await this.battery.overview();
    const name = input.name.trim();
    const config = buildNotifyAutomation({ name, options, devices, phones });
    const { entityId } = await this.flows.create({
      dto: { kind: "automation", name, categoryPath: input.categoryPath },
      copyOf: config,
    });
    const created = await this.editor.loadConfig({ kind: "automation", entityId });
    const key = typeof created.id === "string" ? created.id : null;

    await this.labelIt({ entityId, language: options.language });
    if (key) {
      const record: NotifyRecord = { key, entityId, options };
      await this.overlay.update((overlay) => ({
        ...overlay,
        batteryNotify: record,
        batteryNotifyDeleted: false,
      }));
    }
    return { entityId };
  }

  /**
   * "Ziele ändern": new targets for the existing automation. Only the target list in it changes (the
   * rest stays as the user left it in HA); older layouts are rebuilt once.
   *
   * @throws BadRequestException `BATTERY_NOTIFY_INVALID` for an empty or broken list,
   *   `BATTERY_NOTIFY_TARGET_UNKNOWN` for a service HA does not offer right now,
   *   `BATTERY_NOTIFY_MISSING` when there is no notification to change.
   */
  async setTargets(rawTargets: unknown): Promise<void> {
    const targets = targetsOf({ targets: rawTargets });
    if (!targets.length) {
      throw new BadRequestException(apiError({ message: MESSAGE_ID.batteryNotifyInvalid }));
    }
    const { choices } = await this.choices();
    if (!targets.every((target) => isOffered(target, choices))) {
      throw new BadRequestException(apiError({ message: MESSAGE_ID.batteryNotifyTargetUnknown }));
    }
    const record = normalizeNotifyRecord((await this.overlay.read()).batteryNotify);
    if (!record) {
      throw new NotFoundException(apiError({ message: MESSAGE_ID.batteryNotifyMissing }));
    }

    const next: NotifyRecord = { ...record, options: { ...record.options, targets } };
    await this.overlay.update((overlay) => ({ ...overlay, batteryNotify: next }));
    await this.refresh();
  }

  /**
   * New battery devices into the triggers, gone ones out; or notices that the automation was
   * deleted. Only HomeAce's own triggers and the device list change, the rest stays as the user left
   * it. Never throws: it runs in the background. A call while one runs is not dropped: one more run
   * follows, so a choice saved meanwhile ("Nicht überwachen", rules) still reaches the automation.
   */
  async refresh(): Promise<void> {
    if (this.isRefreshing) {
      this.isRefreshDue = true;
      return;
    }
    this.isRefreshing = true;
    try {
      do {
        this.isRefreshDue = false;
        await this.refreshOnce();
      } while (this.isRefreshDue);
    } finally {
      this.isRefreshing = false;
    }
  }

  private async refreshOnce(): Promise<void> {
    try {
      const saved = normalizeNotifyRecord((await this.overlay.read()).batteryNotify);
      if (!saved) return;

      const stored = await this.editor.loadStoredConfig({ kind: "automation", key: saved.key });
      if (!stored) {
        await this.forget();
        return;
      }

      const [{ devices }, { phones }, record] = await Promise.all([
        this.battery.overview(),
        this.choices(),
        this.currentRecord(saved),
      ]);
      const next = refreshNotifyAutomation({
        config: stored,
        options: record.options,
        devices,
        phones,
      });
      if (next) {
        await this.editor.saveConfig({ kind: "automation", key: record.key, config: next });
        // HomeAce changed it, not someone outside HomeAce: its version says so (never throws)
        await this.versions.recordSaved({ entityId: record.entityId });
        this.logger.log(`Battery notification ${record.entityId}: devices brought up to date`);
      }
    } catch (error) {
      this.logger.warn(`Refreshing the battery notification failed: ${logError(error)}`);
    }
  }

  /** The record under the automation's entity ID of now; a rename since is remembered. */
  private async currentRecord(saved: NotifyRecord): Promise<NotifyRecord> {
    const { registry } = await this.snapshots.get();
    const record = withCurrentEntityId({ record: saved, registry });
    if (record.entityId !== saved.entityId) {
      await this.overlay.update((overlay) => {
        const current = normalizeNotifyRecord(overlay.batteryNotify);
        // Only the entity ID changes; options saved meanwhile ("Ziele ändern") stay
        return current?.key === record.key
          ? { ...overlay, batteryNotify: { ...current, entityId: record.entityId } }
          : overlay;
      });
    }
    return record;
  }

  private async forget(): Promise<void> {
    await this.overlay.update((overlay) => ({
      ...overlay,
      batteryNotify: null,
      batteryNotifyDeleted: true,
    }));
  }

  /** The label "Batterie" (made when missing); a failure only costs the label. */
  private async labelIt({
    entityId,
    language,
  }: {
    entityId: string;
    language: NotifyLanguage;
  }): Promise<void> {
    try {
      const name = LABEL_NAME[language];
      const labels = await this.ha.call<HaLabel[]>({ type: HA_COMMAND.labelRegistryList });
      const existing = labels.find((label) => label.name.toLowerCase() === name.toLowerCase());
      const label =
        existing ??
        (await this.ha.call<HaLabel>({
          type: HA_COMMAND.labelRegistryCreate,
          payload: { name, icon: "mdi:battery-alert-variant-outline" },
        }));
      await this.entries.update({ entityId, changes: { labelIds: [label.label_id] } });
    } catch (error) {
      this.logger.warn(`Label for ${entityId} not set: ${logError(error)}`);
    }
  }
}

function isOffered(target: NotifyTarget, choices: NotifyChoice[]): boolean {
  return choices.some((choice) => JSON.stringify(choice.target) === JSON.stringify(target));
}

export type { NotifyOptions };
