// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";

import FlowBlockChip from "../FlowBlockChip.vue";

const chip = (text: string, isCut: boolean) =>
  mount(FlowBlockChip, {
    props: { kind: "value", text, isCut },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  }).get(".flow-block-chip");

describe("FlowBlockChip: a long text that is to be cut", () => {
  const long = "a".repeat(130);

  it("shows its start and the whole of it on hover", () => {
    expect(chip(long, true).text()).toBe(`${"a".repeat(120)}…`);
    expect(chip(long, true).attributes("title")).toBe(long);
  });

  it("leaves a short one and one not marked as it is", () => {
    expect(chip("kurz", true).attributes("title")).toBeUndefined();
    expect(chip(long, false).text()).toBe(long);
  });
});
