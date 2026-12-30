import { Injectable } from "@nestjs/common";

import { isRecord } from "../common/utils/record";
import { HiddenTextsService } from "../hidden-texts/hidden-texts.service";
import { shownSceneValue } from "../hidden-texts/scene-values";
import type { SceneValue } from "../scenes/scene.model";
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

    const { hides, isGone } = await this.hiddenTexts.inRecords(view.versions);
    const gone = new Set<string>();
    const shownValueOf: ShowValue = ({ entityId, value }) => {
      const shown = shownSceneValue({ entityId, value, hides });
      if (shown !== value && isGone(entityId)) gone.add(entityId);
      return shown;
    };

    const versions = view.versions.map((version) => shownVersion({ version, shownValueOf }));
    return { ...view, versions, ...(gone.size > 0 && { goneHelpers: [...gone] }) };
  }
}

type ShowValue = (options: { entityId: string; value: SceneValue }) => SceneValue;

function shownVersion({
  version,
  shownValueOf,
}: {
  version: Version;
  shownValueOf: ShowValue;
}): Version {
  const { entities } = version.config;
  if (!isRecord(entities)) return version;

  const shown = Object.entries(entities).map(([entityId, raw]) => {
    // A plain state ("on") is allowed too; it becomes an object only where it is hidden
    const value = isRecord(raw) ? raw : { state: raw };
    const shownValue = shownValueOf({ entityId, value });
    return [entityId, shownValue === value ? raw : shownValue];
  });
  return { ...version, config: { ...version.config, entities: Object.fromEntries(shown) } };
}
