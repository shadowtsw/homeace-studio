import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import { MAX_OWN_THEMES } from "@/core/themes/ownThemes";

import { STANDARD_COLORS, type CheckedTheme } from "@/core/themes/themeFormat";
import { useOwnThemesStore } from "@/stores/ownThemesStore";
import { useThemeStore } from "@/stores/themeStore";

const ABENDROT: CheckedTheme = {
  name: "Abendrot",
  author: "Sabine",
  light: STANDARD_COLORS.light,
  dark: STANDARD_COLORS.dark,
  isStrong: false,
  fineTokens: { light: {}, dark: {} },
};

// Without a HA user (no backend answer here) own themes live in this browser
describe("ownThemesStore without a HA user", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("adds a theme under a name nothing else has", async () => {
    const ownThemes = useOwnThemesStore();

    const first = await ownThemes.add(ABENDROT);
    const second = await ownThemes.add(ABENDROT);

    expect(first.name).toBe("Abendrot");
    expect(second.name).toBe("Abendrot (2)");
    expect(ownThemes.themes.map((theme) => theme.ownName)).toEqual(["Abendrot", "Abendrot (2)"]);
  });

  it("refuses one more theme when all are used, instead of dropping it silently", async () => {
    const ownThemes = useOwnThemesStore();
    for (let count = 0; count < MAX_OWN_THEMES; count++) await ownThemes.add(ABENDROT);

    await expect(ownThemes.add({ ...ABENDROT, name: "Zu viel" })).rejects.toMatchObject({
      messageId: "THEME_LIMIT_REACHED",
      data: { params: { count: MAX_OWN_THEMES } },
    });
    expect(ownThemes.themes).toHaveLength(MAX_OWN_THEMES);
  });

  it("shows an own theme once chosen, and Standard after it is deleted", async () => {
    const ownThemes = useOwnThemesStore();
    const themeStore = useThemeStore();
    const { id } = await ownThemes.add(ABENDROT);

    themeStore.selectTheme(id);
    expect(themeStore.theme.ownName).toBe("Abendrot");

    await ownThemes.remove(id);
    expect(ownThemes.themes).toEqual([]);
    expect(themeStore.theme.id).toBe("standard");
  });
});
