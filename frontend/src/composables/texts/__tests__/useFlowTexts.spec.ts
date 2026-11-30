// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { defineComponent } from "vue";

import { i18n } from "@/i18n";
import de from "@/locales/de";
import type { FlowTexts } from "@/utils/flow/toDisplayFlow";

import { useFlowTexts } from "../useFlowTexts";

function flowTexts(): FlowTexts {
  const holder: { texts?: FlowTexts } = {};
  const Reader = defineComponent({
    setup() {
      holder.texts = useFlowTexts().value;
      return () => null;
    },
  });
  mount(Reader, { global: { plugins: [i18n] } });
  if (!holder.texts) throw new Error("no texts");

  return holder.texts;
}

describe("useFlowTexts", () => {
  it("hands every title and label of the locale to the converter", () => {
    const { titles, labels } = flowTexts();

    expect(Object.keys(titles).sort()).toEqual(Object.keys(de.flow.titles).sort());
    expect(Object.keys(labels).sort()).toEqual(Object.keys(de.flow.labels).sort());
  });

  it("names MQTT the way Home Assistant does", () => {
    const { titles, labels } = flowTexts();

    expect([titles.mqtt, labels.topic, labels.payload]).toEqual(["MQTT", "Topic", "Payload"]);
  });
});
