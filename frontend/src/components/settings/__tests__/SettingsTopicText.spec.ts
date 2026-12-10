// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import { GOOD_TO_KNOW_TOPIC } from "@/constants/settings";
import de from "@/locales/de";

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
