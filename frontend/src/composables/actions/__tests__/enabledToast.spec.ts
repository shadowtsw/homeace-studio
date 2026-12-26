import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import { i18n } from "@/i18n";
import de from "@/locales/de";
import { useEntriesStore } from "@/stores/entriesStore";
import type { Entry } from "@/types/entry";

import { bulkToast, enabledFlowToast } from "../enabledToast";

beforeEach(() => {
  setActivePinia(createPinia());
  (i18n.global.locale as unknown as { value: string }).value = "de";
});

describe("the toast after enabling an automation or script (0.17.3, Fund 112)", () => {
  it("says that Home Assistant reloaded: the one automation, or all scripts", () => {
    expect(enabledFlowToast({ entityId: "automation.flur", flowSetUp: "done" })).toEqual({
      text: de.toast.enabledFlow.automation,
    });
    expect(enabledFlowToast({ entityId: "script.flur", flowSetUp: "done" })).toEqual({
      text: de.toast.enabledFlow.script,
    });
  });

  // H2 of the counter-review: the toast named "the automation" although all were reloaded
  it("says that all automations were reloaded when Home Assistant refused the one", () => {
    expect(enabledFlowToast({ entityId: "automation.flur", flowSetUp: "doneAll" })).toEqual({
      text: de.toast.enabledFlow.automationAll,
    });
  });

  it("says what to do when Home Assistant has not loaded it, as an error", () => {
    expect(enabledFlowToast({ entityId: "script.flur", flowSetUp: "pending" })).toEqual({
      text: de.toast.enabledFlowPending.script,
      tone: "error",
    });
  });
});

describe("the toast after a change for several entities", () => {
  const ok = (entityId: string) => ({ entityId, isOk: true });

  it("stays as it was when no automation or script was enabled", () => {
    expect(bulkToast([ok("light.a"), ok("light.b")])).toEqual({
      text: "In HA gespeichert, für 2 Entitäten.",
    });
  });

  it("adds that Home Assistant reloaded for the enabled automations and scripts", () => {
    const toast = bulkToast([ok("light.a"), { ...ok("automation.a"), flowSetUp: "done" }]);

    expect(toast).toEqual({
      text: `In HA gespeichert, für 2 Entitäten. ${de.toast.enabledFlows}`,
    });
  });

  it("adds that all automations were reloaded when Home Assistant refused the one", () => {
    const toast = bulkToast([
      { ...ok("automation.a"), flowSetUp: "doneAll" },
      { ...ok("script.b"), flowSetUp: "done" },
    ]);

    expect(toast).toEqual({
      text: `In HA gespeichert, für 2 Entitäten. ${de.toast.enabledFlows} ${de.toast.enabledFlowsAll}`,
    });
  });

  it("says so, as an error, when one of them is not loaded yet", () => {
    useEntriesStore().entries = [{ entityId: "script.b", name: "Flurlicht" } as Entry];
    const toast = bulkToast([
      { ...ok("automation.a"), flowSetUp: "done" },
      { ...ok("script.b"), flowSetUp: "pending" },
    ]);

    // By name where the list knows it, else by its ID: a bare "not all" left the user searching
    expect(toast).toEqual({
      text: "In HA gespeichert, für 2 Entitäten. Aktiviert, aber von Home Assistant noch nicht geladen: „Flurlicht“. Lade in Home Assistant die Automationen und Skripte neu.",
      tone: "error",
    });
  });

  it("names at most three of those not loaded and counts the rest", () => {
    const toast = bulkToast(
      ["a", "b", "c", "d", "e"].map((id) => ({ ...ok(`script.${id}`), flowSetUp: "pending" })),
    );

    expect(toast.text).toContain(
      "noch nicht geladen: „script.a“, „script.b“, „script.c“ und 2 weitere. Lade",
    );
  });

  it("keeps the count and the reason of what HA refused, with the reload after them", () => {
    const toast = bulkToast([
      { ...ok("automation.a"), flowSetUp: "done" },
      { entityId: "light.b", isOk: false },
    ]);

    expect(toast).toEqual({
      text: `Für 1 von 2 gespeichert. ${de.toast.enabledFlows}`,
      tone: "error",
    });
  });
});
