// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { MergeChoice, SplitChoice } from "@/utils/categories/cleanupSelection";

import CleanupMergeRow from "../CleanupMergeRow.vue";
import CleanupSplitRow from "../CleanupSplitRow.vue";

const TAB = String.fromCharCode(9);
const i18n = () => createI18n({ legacy: false, locale: "de", messages: { de } });

describe("tidy-up rows: a target with a control character says so (0.18.0)", () => {
  it("a merge whose names all have a tab marks its line", () => {
    const target = `Lichter${TAB}`;
    const names = [`Licht${TAB}`, target];
    const choice: MergeChoice = {
      key: "merge:x",
      kind: "merge",
      names,
      to: target,
      counts: {},
      isOn: false,
    };
    const wrapper = mount(CleanupMergeRow, {
      props: { choice, isOn: false, to: target },
      global: { plugins: [i18n()] },
    });

    expect(wrapper.text()).toContain(de.cleanup.targetCharacters);
  });

  it("a merge with a plain target stays quiet", () => {
    const choice: MergeChoice = {
      key: "merge:y",
      kind: "merge",
      names: [`Licht${TAB}`, "Lichter"],
      to: "Lichter",
      counts: {},
      isOn: false,
    };
    const wrapper = mount(CleanupMergeRow, {
      props: { choice, isOn: false, to: "Lichter" },
      global: { plugins: [i18n()] },
    });

    expect(wrapper.text()).not.toContain(de.cleanup.targetCharacters);
  });

  it("a split target typed with a tab marks its line", () => {
    const choice: SplitChoice = {
      key: "split:Büro - Licht",
      kind: "split",
      from: "Büro - Licht",
      to: "Büro/Licht",
      isCertain: true,
      counts: {},
      isOn: true,
    };
    const props = { choice, choices: [choice], allPaths: [], isOn: true };
    const quiet = mount(CleanupSplitRow, {
      props: { ...props, to: "Büro/Licht" },
      global: { plugins: [i18n()] },
    });
    const marked = mount(CleanupSplitRow, {
      props: { ...props, to: `Büro/Li${TAB}cht` },
      global: { plugins: [i18n()] },
    });

    expect(quiet.text()).not.toContain(de.cleanup.targetCharacters);
    expect(marked.text()).toContain(de.cleanup.targetCharacters);
  });
});
