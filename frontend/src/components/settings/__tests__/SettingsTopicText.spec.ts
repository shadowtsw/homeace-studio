// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import { GOOD_TO_KNOW_TOPIC } from "@/constants/settings";
import de from "@/locales/de";
import { useAuthStore } from "@/stores/authStore";
import { useSurroundingsStore } from "@/stores/surroundingsStore";
import type { Place } from "@/types/surroundings";

import SettingsTopicText from "../SettingsTopicText.vue";

const paragraphs = (topic: (typeof GOOD_TO_KNOW_TOPIC)[keyof typeof GOOD_TO_KNOW_TOPIC]) =>
  mount(SettingsTopicText, {
    props: { topic },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  })
    .findAll("p")
    .map((p) => p.text());

describe("SettingsTopicText: „Was ist was“ (0.16.3)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("says how navigation, filters and search work together, between the text and „more“", () => {
    const { text, together, more } = de.settings.goodToKnow.columns;

    expect(paragraphs(GOOD_TO_KNOW_TOPIC.columns)).toEqual([text, together, more]);
  });

  it("other topics keep their two paragraphs", () => {
    const { text, more } = de.settings.goodToKnow.saving;

    expect(paragraphs(GOOD_TO_KNOW_TOPIC.saving)).toEqual([text, more]);
  });
});

/** What the app has always said; the container changes only the sentences it cannot keep. */
const IN_HA = {
  whereStored:
    "Auf diesem Gerät bleiben die Helligkeit, weil sie vom Gerät abhängt, und was HomeAce sich von selbst merkt: Spaltenbreiten, eingeklappte Details, offene Tabs, Ordner oder Bereiche, gewählte Filter. Öffnest du HomeAce ohne Home Assistant davor, gilt alles nur auf diesem Gerät. Für das ganze Haus gelten die Batterie-Einstellungen: Schwelle, Regeln, Batterietypen und „Nicht überwachen“. Sie liegen bei HomeAce und sind in den Backups von Home Assistant enthalten.",
  versions:
    "Die letzten 20 Versionen bleiben, danach fällt die älteste weg. Mit „Merken“ und einem Namen hältst du bis zu 10 Versionen dauerhaft fest. Zurückholen speichert die Version in Home Assistant und sichert vorher den jetzigen Stand. Gelöschte Automationen, Skripte und Szenen liegen 30 Tage mit ihren Versionen in der Durchsicht unter „Kürzlich gelöscht“. Alles liegt bei HomeAce und ist in den Backups von Home Assistant enthalten.",
};
const OWN_BACKUP =
  "Was HomeAce selbst speichert, liegt im Ordner „/config“ des Containers. Die Backups von Home Assistant enthalten ihn nicht: Sichere ihn selbst.";

describe("SettingsTopicText: what HA's backups cover, by place", () => {
  const container = { haUrl: "http://nas:8123", dataFolder: "/config" };
  const more = (topic: "whereStored" | "versions") =>
    paragraphs(GOOD_TO_KNOW_TOPIC[topic])[1]?.replaceAll(/\s+/g, " ");
  beforeEach(() => setActivePinia(createPinia()));

  it.each<Place>(["app", "demoApp", "demo", "local"])(
    "stays as it was in the place %s",
    (place) => {
      useSurroundingsStore().set({ place, container });

      expect(more("whereStored")).toBe(IN_HA.whereStored);
      expect(more("versions")).toBe(IN_HA.versions);
    },
  );

  it("names the folder to back up in HomeAce's own container, and promises no HA backup", () => {
    useSurroundingsStore().set({ place: "container", container });

    expect(more("whereStored")).toBe(
      IN_HA.whereStored
        .replace(`${de.settings.goodToKnow.whereStored.withoutHa} `, "")
        .replace(de.settings.goodToKnow.whereStored.backup, OWN_BACKUP),
    );
    expect(more("versions")).toBe(
      IN_HA.versions.replace(de.settings.goodToKnow.versions.backup, OWN_BACKUP),
    );
  });

  it("promises nothing about backups while the container has not said its folder yet", () => {
    useAuthStore().mode = "session";

    for (const topic of ["whereStored", "versions"] as const) {
      expect(more(topic)).not.toContain("Backups");
      expect(more(topic)).not.toContain("ohne Home Assistant davor");
      expect(more(topic)).not.toMatch(/[{}]/);
    }
  });
});
