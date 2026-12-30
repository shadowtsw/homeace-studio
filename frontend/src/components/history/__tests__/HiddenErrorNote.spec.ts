// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import FlowBlockRunNote from "@/components/flow/FlowBlockRunNote.vue";
import de from "@/locales/de";
import type { DisplayBlock } from "@/types/editor";
import type { BlockRunState } from "@/utils/runs/runStates";

import RunStepRow from "../RunStepRow.vue";

const NOTE = de.history.errors.hidden;
const block = { id: "actions.0", section: "actions", title: "Licht an", chips: [], branches: [] };

const failed = (more: Partial<BlockRunState>): BlockRunState => ({
  status: "error",
  error: "Value … for number.x is outside valid range",
  value: null,
  wanted: null,
  of: null,
  delaySeconds: null,
  choice: null,
  ...more,
});

const plugins = () => [createI18n({ legacy: false, locale: "de", messages: { de } })];
const inHistory = (state: BlockRunState): string =>
  mount(RunStepRow, {
    props: {
      block: block as unknown as DisplayBlock,
      states: new Map([[block.id, state]]),
      depth: 0,
      isTechnicalDetailsVisible: false,
    },
    global: { plugins: plugins() },
  }).text();
const onFlow = (state: BlockRunState): string =>
  mount(FlowBlockRunNote, { props: { runState: state }, global: { plugins: plugins() } }).text();

/** The sentence under an error of which a part was left out. */
describe.each([
  ["in the run history", inHistory],
  ["on the block of the flow", onFlow],
])("a hidden part of an error %s", (_where, textOf) => {
  beforeEach(() => setActivePinia(createPinia()));

  it("is named under the error", () => {
    expect(textOf(failed({ isErrorHidden: true }))).toContain(NOTE);
  });

  it("is not named when all of the error is there", () => {
    expect(textOf(failed({}))).not.toContain(NOTE);
  });

  it("is not named when our own words stand in the place of the error", () => {
    const error = "Entity light.desk is unavailable: …";

    expect(textOf(failed({ error, isErrorHidden: true }))).not.toContain(NOTE);
  });
});
