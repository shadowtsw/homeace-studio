// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";

import { useLabelLimit } from "../useLabelLimit";

const ids = (count: number) => Array.from({ length: count }, (_, index) => `label_${index}`);
const FULL = "Höchstens 50 Labels pro Eintrag.";

function setup(): ReturnType<typeof useLabelLimit> {
  let limit: ReturnType<typeof useLabelLimit> | undefined;
  mount(
    defineComponent({
      setup() {
        limit = useLabelLimit();
        return () => null;
      },
    }),
    { global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] } },
  );
  return limit as ReturnType<typeof useLabelLimit>;
}

describe("useLabelLimit", () => {
  it("blocks adding from 50 labels on, with the reason", () => {
    const { blockedFor } = setup();

    expect(blockedFor(ids(49))).toBeNull();
    expect(blockedFor(ids(50))).toBe(FULL);
    expect(blockedFor(ids(60))).toBe(FULL);
  });

  it("for several: only when one that lacks the label is full", () => {
    const { blockedForAny } = setup();
    const labelIdsOf = [ids(50), ids(3)];

    expect(blockedForAny({ labelId: "label_1", labelIdsOf })).toBeNull();
    expect(blockedForAny({ labelId: "other", labelIdsOf })).toBe(FULL);
    expect(blockedForAny({ labelId: null, labelIdsOf })).toBe(FULL);
    expect(blockedForAny({ labelId: "other", labelIdsOf: [ids(3), ids(49)] })).toBeNull();
  });
});
