import { Injectable } from "@nestjs/common";

import { isRecord } from "../common/utils/record";
import type { HidesRecord } from "../hidden-texts/hidden-text";
import { HiddenTextsService } from "../hidden-texts/hidden-texts.service";
import { shownSceneValue } from "../hidden-texts/scene-values";
import { VERSION_KIND, type Version, type VersionsView } from "./versions.model";

/**
 * Versions as the browser gets them: a scene's config holds the value of a password helper, it goes
 * out sealed (hidden-texts/scene-values.ts). Bringing a version back needs only its ID, so the kept
 * config stays as it is.
 */
@Injectable()
export class ShownVersionsService {
  constructor(private readonly hiddenTexts: HiddenTextsService) {}

  async of<View extends VersionsView>(view: View): Promise<View> {
    if (view.ref.kind !== VERSION_KIND.scene) return view;

    const hides = await this.hiddenTexts.hidesIn(view.versions);
    return { ...view, versions: view.versions.map((version) => shownVersion({ version, hides })) };
  }
}

function shownVersion({ version, hides }: { version: Version; hides: HidesRecord }): Version {
  const { entities } = version.config;
  if (!isRecord(entities)) return version;

  const shown = Object.entries(entities).map(([entityId, raw]) => {
    // A plain state ("on") is allowed too; it becomes an object only where it is hidden
    const value = isRecord(raw) ? raw : { state: raw };
    const shownValue = shownSceneValue({ entityId, value, hides });
    return [entityId, shownValue === value ? raw : shownValue];
  });
  return { ...version, config: { ...version.config, entities: Object.fromEntries(shown) } };
}
