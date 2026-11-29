import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import { useLayoutStore } from "@/stores/layoutStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useStudioStore } from "@/stores/studioStore";

import { useStudioSelection } from "../useStudioSelection";

const ENTRY = "automation.flur_licht";

function setup({ isKeepingFolded }: { isKeepingFolded: boolean }) {
  const layout = useLayoutStore();
  const settings = useSettingsStore();
  layout.isDetailFolded = true;
  settings.isKeepingDetailsFolded = isKeepingFolded;
  return { layout, selection: useStudioSelection() };
}

describe("useStudioSelection", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("unfolds folded details when an entry opens (the default)", () => {
    const { layout, selection } = setup({ isKeepingFolded: false });

    selection.selectEntry(ENTRY);

    expect(useStudioStore().selectedEntityId).toBe(ENTRY);
    expect(layout.isDetailFolded).toBe(false);
    expect(selection.isDetailOpen.value).toBe(true);
  });

  it("leaves them folded with „eingeklappt lassen“; a phone still opens the detail layer", () => {
    const { layout, selection } = setup({ isKeepingFolded: true });

    selection.selectEntry(ENTRY);

    expect(useStudioStore().selectedEntityId).toBe(ENTRY);
    expect(layout.isDetailFolded).toBe(true);
    expect(selection.isDetailOpen.value).toBe(true);
  });

  it("treats a check-up card like an entry", () => {
    const kept = setup({ isKeepingFolded: true });
    kept.selection.openCard();
    expect(kept.layout.isDetailFolded).toBe(true);

    kept.layout.isDetailFolded = true;
    useSettingsStore().isKeepingDetailsFolded = false;
    kept.selection.openCard();
    expect(kept.layout.isDetailFolded).toBe(false);
  });
});
