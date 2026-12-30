// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { CheckupFinding } from "@/services/checkupService";
import { BUSY_KEY, useBusyStore } from "@/stores/busyStore";
import { useCheckupStore } from "@/stores/checkupStore";

import CheckupBanner from "../CheckupBanner.vue";

function finding(kind: CheckupFinding["kind"]): CheckupFinding {
  return {
    key: `${kind}:automation.a`,
    kind,
    entityId: "automation.a",
    name: "Licht",
    entryKind: "automation",
    refs: [],
    lastTriggered: null,
    isOn: true,
    failedAt: null,
    error: null,
  };
}

function setup(...findings: CheckupFinding[]) {
  const wrapper = mount(CheckupBanner, {
    props: { findings, hasFlow: true, isBusy: false },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });

  return { wrapper, hide: (index: number) => wrapper.findAll(".checkup-banner__quiet")[index]! };
}

// 0.18, Fund 201: "Wird nirgends benutzt" although a template helper could not be read
describe("CheckupBanner: what HomeAce could not read", () => {
  beforeEach(() => setActivePinia(createPinia()));
  const unread = [{ entityId: "sensor.pv", name: "PV", isFailed: true as const }];

  it("names it where it says that nobody uses the helper, and only there", () => {
    useCheckupStore().unread = unread;

    expect(setup(finding("unused")).wrapper.text()).toContain("Nicht gelesen: „PV“");
    expect(setup(finding("stale")).wrapper.text()).not.toContain("Nicht gelesen");
  });
});

describe("CheckupBanner: hiding a finding", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("shows that it is on its way, and takes no second click meanwhile", async () => {
    const stale = finding("stale");
    const { wrapper, hide } = setup(stale, finding("gone"));
    let finish: () => void = () => undefined;
    const answer = new Promise<void>((done) => (finish = done));

    expect(hide(0).attributes("aria-busy")).toBe("false");
    await hide(0).trigger("click");
    expect(wrapper.emitted("ignore")).toEqual([[stale.key]]);

    const running = useBusyStore().track(BUSY_KEY.ignoreFinding(stale.key), () => answer);
    await wrapper.vm.$nextTick();
    expect(hide(0).attributes("aria-busy")).toBe("true");
    expect(hide(0).attributes("disabled")).toBeDefined();
    expect(hide(1).attributes("aria-busy")).toBe("false");

    await hide(0).trigger("click");
    expect(wrapper.emitted("ignore")).toHaveLength(1);

    finish();
    await running;
    await wrapper.vm.$nextTick();
    expect(hide(0).attributes("aria-busy")).toBe("false");
    expect(hide(0).attributes("disabled")).toBeUndefined();
  });
});

describe("CheckupBanner: an error with a part left out", () => {
  beforeEach(() => setActivePinia(createPinia()));

  const failed = (more: Partial<CheckupFinding>) =>
    setup({ ...finding("failed"), error: "Value … is outside", ...more }).wrapper.text();

  it("says so under the error, and only then", () => {
    expect(failed({ isErrorHidden: true })).toContain(de.history.errors.hidden);
    expect(failed({})).not.toContain(de.history.errors.hidden);
  });
});

describe("CheckupBanner: why an automation stands still because of its blueprint", () => {
  beforeEach(() => setActivePinia(createPinia()));

  const still = (blueprint: Partial<CheckupFinding["blueprint"]>): CheckupFinding => ({
    ...finding("standStill"),
    blueprint: {
      name: "Flurlicht",
      path: "homeace/flurlicht.yaml",
      reason: "unknown",
      ...blueprint,
    },
  });
  const said = (blueprint: Partial<CheckupFinding["blueprint"]>) => setup(still(blueprint)).wrapper;

  it("names the unfinished step of the blueprint instead of asking for a value (0.17.2, Fund 74)", () => {
    const step = { section: "condition", kind: "template" } as const;
    const wrapper = said({ reason: "unfinished", step });
    expect(wrapper.text()).toContain(
      "In der Blueprint „Flurlicht“ ist „Template“ noch nicht ausgefüllt.",
    );
    expect(wrapper.text()).not.toContain("Wert eintragen");
  });

  it("says HA's own words when it refuses the values here, and where to look when nobody knows", () => {
    expect(said({ reason: "refused", detail: "actions: no" }).text()).toContain(
      "mit den Werten hier ergibt (actions: no)",
    );
    expect(said({ reason: "unknown" }).text()).toContain(
      "Der Grund steht im Protokoll von Home Assistant.",
    );
  });

  it("asks for a value when one is missing", () => {
    const wrapper = said({ reason: "needsInput" });
    expect(wrapper.text()).toContain("verlangt jetzt etwas, das hier fehlt");
    expect(wrapper.text()).toContain("Wert eintragen");
  });

  it("says it is on but never starts when a trigger reads a helper value (0.17.3, Fund 80)", () => {
    const wrapper = said({ reason: "fixedOnly", detail: "Grenze" });
    expect(wrapper.text()).toContain(
      "Home Assistant startet das nie, obwohl es an ist: Ein Auslöser der Blueprint „Flurlicht“ liest „Grenze“",
    );
    expect(wrapper.text()).toContain("Trag für „Grenze“ einen festen Wert ein und speichere");
    expect(wrapper.text()).toContain("Wert eintragen");
  });

  it("does not say it is on when it is switched off (0.17.3, Fund 103)", () => {
    const finding = { ...still({ reason: "fixedOnly", detail: "Grenze" }), isOn: false };
    const text = setup(finding).wrapper.text();

    expect(text).not.toContain("obwohl es an ist");
    expect(text).toContain("Ist ausgeschaltet und startet auch eingeschaltet nie:");
    expect(text).toContain("dann startet es wieder, sobald es an ist.");
    expect(text).toContain("Wert eintragen");
  });
});
