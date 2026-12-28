import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { effectScope, nextTick, type EffectScope } from "vue";

import { DETAIL_CACHE_MAX_ENTRIES } from "@/constants/detailCache";
import { useAuthStore } from "@/stores/authStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useDetailCacheStore } from "@/stores/detailCacheStore";
import { useDraftsStore } from "@/stores/draftsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useTracesStore } from "@/stores/tracesStore";

import { useDetailCacheCare } from "../useDetailCacheCare";

const A = "automation.a";
let scope: EffectScope;

function remember(entityId: string): void {
  const cache = useDetailCacheStore();
  cache.answered(cache.ask("flow", entityId), { entityId });
}
const isKnown = (entityId: string): boolean =>
  useDetailCacheStore().open("flow", entityId) !== null;

beforeEach(() => {
  setActivePinia(createPinia());
  useDetailCacheStore().setHeard(true);
  scope = effectScope();
  scope.run(useDetailCacheCare);
  remember(A);
});
afterEach(() => scope.stop());

describe("useDetailCacheCare", () => {
  it("another language empties it", () => {
    const settings = useSettingsStore();
    settings.locale = settings.locale === "de" ? "en" : "de";

    expect(isKnown(A)).toBe(false);
  });

  it("logging out empties it at once, also when another window did it", () => {
    useAuthStore().isLeaving = true;

    expect(isKnown(A)).toBe(false);
  });

  it("another user logged in: nothing of the one before is shown again", () => {
    useAuthStore().sessionState = "otherUser";

    expect(isKnown(A)).toBe(false);
  });

  it("an entry with unsaved edits stays while others make room", async () => {
    useDraftsStore().keepBlueprintValues({ entityId: A, saved: {}, value: { a: 1 } });
    await nextTick();
    for (let index = 0; index <= DETAIL_CACHE_MAX_ENTRIES; index++) remember(`script.s${index}`);

    expect(isKnown(A)).toBe(true);
    expect(isKnown("script.s0")).toBe(false);
  });

  it("a blueprint changed in HomeAce: everything may be old (U65)", () => {
    const cache = useDetailCacheStore();
    const blueprints = useBlueprintsStore();
    void blueprints.load({ isChanged: true }).catch(() => undefined);
    cache.open("flow", A);

    expect(cache.waitingFor("flow", A)?.isStale).toBe(true);
  });

  it("saved values of a blueprint: the flow made of the old ones is not shown again", () => {
    useTracesStore().noteValuesSaved(A);

    expect(isKnown(A)).toBe(false);
  });
});
