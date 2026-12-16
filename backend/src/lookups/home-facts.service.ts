import { Injectable } from "@nestjs/common";

import type { HomeFacts } from "../core/blueprints/form/formModel";
import { HaConnectionService } from "../ha/ha-connection.service";
import { HA_COMMAND } from "../ha/ha.constants";
import type {
  HaArea,
  HaConfigEntry,
  HaDevice,
  HaEntityRegistryEntry,
  HaState,
} from "../ha/ha.types";
import { toDeviceOptions, toHomeFacts, type DeviceOption, type HomeSources } from "./home-facts";

/** Reads what HA knows about entities, devices and areas, for blueprint fields and their checks. */
@Injectable()
export class HomeFactsService {
  constructor(private readonly ha: HaConnectionService) {}

  /** The home as `buildForm` checks values against it. */
  async facts(): Promise<HomeFacts> {
    const sources = await this.sources();

    return toHomeFacts(sources);
  }

  async devices(): Promise<DeviceOption[]> {
    const sources = await this.sources();

    return toDeviceOptions(sources);
  }

  private async sources(): Promise<HomeSources> {
    const [states, registry, devices, areas, configEntries] = await Promise.all([
      this.ha.call<HaState[]>({ type: HA_COMMAND.getStates }),
      this.ha.call<HaEntityRegistryEntry[]>({ type: HA_COMMAND.entityRegistryList }),
      this.ha.call<HaDevice[]>({ type: HA_COMMAND.deviceRegistryList }),
      this.ha.call<HaArea[]>({ type: HA_COMMAND.areaRegistryList }),
      this.ha.call<HaConfigEntry[]>({ type: HA_COMMAND.configEntriesGet }),
    ]);

    return { states, registry, devices, areas, configEntries };
  }
}
