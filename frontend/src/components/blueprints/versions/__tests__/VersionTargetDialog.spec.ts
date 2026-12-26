// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useEntriesStore } from "@/stores/entriesStore";
import type { Entry } from "@/types/entry";
import type { PlanNotice } from "@/utils/blueprints/planNotices";
import { TARGET_HINT, type TargetRow } from "@/utils/blueprints/versionTargets";

import VersionTargetDialog from "../VersionTargetDialog.vue";

const rows: TargetRow[] = [
  { entityId: "automation.oben", from: 1, hints: [{ kind: TARGET_HINT.fits }], canPick: true },
  {
    entityId: "automation.unten",
    from: 1,
    hints: [{ kind: TARGET_HINT.missing, names: ["Lampe"] }],
    canPick: false,
  },
  {
    entityId: "automation.keller",
    from: 2,
    hints: [{ kind: TARGET_HINT.unused, names: ["Wartezeit"] }, { kind: TARGET_HINT.running }],
    canPick: true,
  },
];

function setup(mode: "save" | "move", notices: PlanNotice[] = [], isFromEntry = false) {
  return mount(VersionTargetDialog, {
    props: {
      mode,
      number: 3,
      from: 2,
      rows,
      notices,
      changes: ["Lampe neu"],
      isFromEntry,
      isBusy: false,
    },
    attachTo: document.body,
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

describe("VersionTargetDialog (Für welche Automationen soll Version N gelten?)", () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("picks every row that can be and says what each one means", () => {
    const wrapper = setup("save");

    expect(wrapper.text()).toContain("Für welche Automationen soll Version 3 gelten?");
    expect(wrapper.find("[data-version-confirm]").text()).toBe("Für 2 von 3 speichern");
    const locked = wrapper.find('[data-version-row="automation.unten"] input');
    expect((locked.element as HTMLInputElement).disabled).toBe(true);
    expect(wrapper.find('[data-version-row="automation.unten"]').text()).toContain(
      "„Lampe“ fehlt hier, die Automation stünde danach still",
    );
    const keller = wrapper.find('[data-version-row="automation.keller"]').text();
    expect(keller).toContain("hat in Version 3 keine Wirkung mehr");
    expect(keller).toContain("Läuft gerade: Speichern bricht den Durchlauf ab");
    expect(wrapper.find("[data-version-fill]").exists()).toBe(false);
  });

  // Fund 85 b: an automation disabled in HA is in the list, with the app's word for it
  it("names an automation disabled in HA, one switched off and one standing still", () => {
    const entry = (entityId: string, more: Partial<Entry>) =>
      ({ entityId, name: entityId, kind: "automation", categoryPath: "Haus", ...more }) as Entry;
    useEntriesStore().entries = [
      entry("automation.oben", { isDisabled: true, state: "unavailable" }),
      entry("automation.unten", { state: "off" }),
      entry("automation.keller", { state: "unavailable" }),
    ];
    const wrapper = setup("save");
    const sub = (id: string) => wrapper.find(`[data-version-row="${id}"] small`).text();

    expect(sub("automation.oben")).toBe("Haus · deaktiviert");
    expect(sub("automation.unten")).toBe("Haus · ausgeschaltet");
    expect(sub("automation.keller")).toBe("Haus · steht still");
  });

  it("saves with none picked, so all stay on the version so far", async () => {
    const wrapper = setup("save");
    await wrapper.find("[data-version-none]").trigger("click");

    expect(wrapper.find("[data-version-confirm]").text()).toBe(
      "Speichern, alle bleiben auf Version 2",
    );
    await wrapper.find("[data-version-confirm]").trigger("click");
    expect(wrapper.emitted("confirm")).toEqual([[[]]]);
  });

  it("moves only what is picked and offers Wert eintragen for a missing value", async () => {
    const wrapper = setup("move");

    expect(wrapper.find('[data-version-row="automation.keller"]').text()).toContain(
      "jetzt Version 2",
    );
    await wrapper.find('[data-version-row="automation.oben"] input').trigger("change");
    expect(wrapper.find("[data-version-confirm]").text()).toBe("Für 1 von 3 umstellen");
    await wrapper.find("[data-version-confirm]").trigger("click");
    expect(wrapper.emitted("confirm")).toEqual([[["automation.keller"]]]);

    await wrapper.find("[data-version-fill]").trigger("click");
    expect(wrapper.emitted("fill")).toEqual([["automation.unten"]]);
  });

  // Session 140 continued: "Umstellen …" says what saving says, in the same words, as a hint
  it("names own steps asking for a lost trigger ID in the same words when saving and moving", () => {
    const asking: TargetRow = {
      entityId: "automation.bad",
      from: 1,
      hints: [{ kind: TARGET_HINT.lostAsks, names: ["Danach"], ids: ["fenster_auf"] }],
      canPick: true,
    };
    const texts = (["save", "move"] as const).map((mode) => {
      const wrapper = mount(VersionTargetDialog, {
        props: { mode, number: 3, from: 1, rows: [asking], changes: [], isBusy: false },
        global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
      });
      const input = wrapper.find('[data-version-row="automation.bad"] input');
      expect((input.element as HTMLInputElement).checked).toBe(false);
      expect((input.element as HTMLInputElement).disabled).toBe(false);
      return wrapper.find('[data-version-hint="lostAsks"]').text();
    });

    expect(texts[0]).toBe(
      "„Danach“: die eigenen Schritte hier fragen nach „fenster_auf“. In Version 3 hat kein Auslöser diese ID, sie laufen dann nicht mehr. Ohne Haken bleibt sie auf ihrer Version.",
    );
    expect(texts[1]).toBe(texts[0]);
  });

  it("says from one automation's head where several move at once, not from Benutzt von", () => {
    const fromHead = setup("move", [], true).find("[data-version-several]");
    expect(fromHead.text()).toBe("Mehrere auf einmal: über „Benutzt von“ der Blueprint.");
    document.body.innerHTML = "";

    expect(setup("move").find("[data-version-several]").exists()).toBe(false);
    expect(setup("save", [], true).find("[data-version-several]").exists()).toBe(false);
  });

  it("cannot move with nothing picked", async () => {
    const wrapper = setup("move");
    await wrapper.find("[data-version-none]").trigger("click");

    const confirm = wrapper.find("[data-version-confirm]");
    expect(confirm.text()).toBe("Keine gewählt");
    expect((confirm.element as HTMLButtonElement).disabled).toBe(true);
  });

  it("says before saving that the file changed outside and which versions drop", () => {
    const notices: PlanNotice[] = [
      { kind: "outside", icon: "mdi-file-alert-outline", text: "Außerhalb geändert" },
      { kind: "dropping", icon: "mdi-delete-clock-outline", text: "Version 1 fällt weg" },
    ];

    const wrapper = setup("save", notices);

    expect(wrapper.find('[data-version-notice="outside"]').text()).toBe("Außerhalb geändert");
    expect(wrapper.find('[data-version-notice="dropping"]').text()).toBe("Version 1 fällt weg");
    expect(setup("save").find("[data-version-notice]").exists()).toBe(false);
  });

  it("keeps one that stands still picked, with the reason, also after „Keine“ (0.17.2, Fund 74)", async () => {
    const wrapper = setup("save");
    const still: TargetRow[] = [
      rows[0]!,
      {
        entityId: "automation.flur",
        from: 2,
        hints: [
          { kind: "still", isUnfinished: true },
          { kind: "stillMissing", names: ["Lampe"] },
        ],
        canPick: false,
        goesAlong: true,
      },
      {
        entityId: "automation.bad",
        from: 2,
        hints: [{ kind: "refused", reason: "actions: no" }],
        canPick: false,
      },
    ];
    await wrapper.setProps({ rows: still });
    await wrapper.find("[data-version-none]").trigger("click");

    const flur = wrapper.find('[data-version-row="automation.flur"]');
    const box = flur.find("input").element as HTMLInputElement;
    expect([box.checked, box.disabled]).toEqual([true, true]);
    expect(flur.text()).toContain("Steht still, weil Version 2 unfertig ist. Geht deshalb mit.");
    expect(flur.text()).toContain("Steht auch danach still, bis du dort „Lampe“ einträgst");
    expect(wrapper.find('[data-version-row="automation.bad"]').text()).toContain(
      "Bleibt auf Version 2: Home Assistant würde Version 3 hier nicht laden (actions: no)",
    );
    await wrapper.find("[data-version-confirm]").trigger("click");
    expect(wrapper.emitted("confirm")).toEqual([[["automation.flur"]]]);
  });
  it("says in its own words which run setting HA does not take (0.17.3, Fund 79)", async () => {
    const wrapper = setup("save");
    const why = { kind: "runSetting", setting: "max", value: "1", name: "Läufe" } as const;
    const mode = { kind: "runSetting", setting: "mode", value: "Single", name: "Flur" } as const;
    const reason = "Läufe: max: value must be at least 2";
    await wrapper.setProps({
      rows: [
        {
          entityId: "automation.bad",
          from: 2,
          hints: [{ kind: "refused", reason, why }],
          canPick: false,
        },
        {
          entityId: "automation.flur",
          from: 2,
          hints: [
            { kind: "still", isUnfinished: false },
            { kind: "stillRefused", reason: "Flur: mode: …", why: mode },
          ],
          canPick: false,
          goesAlong: true,
        },
      ],
    });

    const bad = wrapper.find('[data-version-row="automation.bad"]').text();
    expect(bad).toContain(
      "Bleibt auf Version 2: „Läufe“ ergibt als Höchstzahl der Durchläufe 1, Home Assistant verlangt eine ganze Zahl ab 2",
    );
    expect(bad).not.toContain("value must be");
    expect(wrapper.find('[data-version-row="automation.flur"]').text()).toContain(
      "Steht auch danach still: „Flur“ ergibt den Modus „Single“, Home Assistant kennt nur single, restart, queued und parallel",
    );
  });

  it("says the other keys beside the steps in its own words too (0.17.3, Fund 93)", async () => {
    const wrapper = setup("save");
    const said = {
      max_exceeded: [
        "quiet",
        "„Flur“ ergibt als Meldung bei zu vielen Durchläufen „quiet“, Home Assistant kennt nur silent",
      ],
      trace: [
        "stored_traces: -1",
        "„Flur“ ergibt bei den gemerkten Durchläufen „stored_traces: -1“, Home Assistant nimmt dort nur stored_traces",
      ],
      initial_state: [
        "maybe",
        "„Flur“ ergibt als Zustand beim Start „maybe“, Home Assistant verlangt an oder aus",
      ],
      icon: ["5", "„Flur“ ergibt als Symbol „5“, Home Assistant verlangt die Form präfix:name"],
      fields: [
        "a.selector: {}",
        "„Flur“ ergibt bei den Feldern des Skripts „a.selector: {}“, Home Assistant nimmt je Feld nur",
      ],
    } as const;
    const settings = Object.keys(said) as (keyof typeof said)[];
    const rows = settings.map((setting): TargetRow => ({
      entityId: `automation.${setting}`,
      from: 2,
      hints: [
        {
          kind: "refused",
          reason: `Flur: ${setting}: …`,
          why: { kind: "runSetting", setting, value: said[setting][0], name: "Flur" },
        },
      ],
      canPick: false,
    }));
    await wrapper.setProps({ rows });

    for (const [setting, [, text]] of Object.entries(said)) {
      const row = wrapper.find(`[data-version-row="automation.${setting}"]`).text();
      expect(row).toContain(`Bleibt auf Version 2: ${text}`);
      expect(row).not.toContain(`${setting}: …`);
    }
  });

  it("says a kind of selector HA does not know in the row, and the row can still be picked (Fund 93)", async () => {
    const wrapper = setup("save");
    await wrapper.setProps({
      rows: [
        {
          entityId: "script.a",
          from: 2,
          hints: [{ kind: TARGET_HINT.unknownKind, names: ["nope"] }],
          canPick: true,
        },
        {
          entityId: "script.b",
          from: 2,
          hints: [{ kind: TARGET_HINT.unknownKind, names: ["nope", "nada"] }],
          canPick: true,
        },
      ],
    });

    const row = wrapper.find('[data-version-row="script.a"]');
    // Owner 22.12. (Session 144 Punkt 9): the list's HA version, not the running one; maybe refused
    expect(row.text()).toContain(
      "„nope“: unbekannte Art (Stand Home Assistant 2026.12). Home Assistant lehnt sie vielleicht ab.",
    );
    expect((row.find("input").element as HTMLInputElement).disabled).toBe(false);
    expect(wrapper.find('[data-version-row="script.b"]').text()).toContain(
      "„nope“, „nada“: unbekannte Arten (Stand Home Assistant 2026.12). Home Assistant lehnt sie vielleicht ab.",
    );
  });

  it("says why a value needs to be fixed instead of HA's English sentence (0.17.3, Fund 83)", async () => {
    const wrapper = setup("move");
    const reason = "Grenze: Use of 'states' is not supported in limited templates";
    const why = { kind: "fixedOnly", name: "Grenze", reason } as const;
    await wrapper.setProps({
      rows: [
        {
          entityId: "automation.bad",
          from: 1,
          hints: [{ kind: "refused", reason, why }],
          canPick: false,
        },
      ],
    });

    const bad = wrapper.find('[data-version-row="automation.bad"]').text();
    expect(bad).toContain(
      "Bleibt auf Version 1: „Grenze“ braucht hier einen festen Wert, weil ein Auslöser ihn liest; Helfer und Formeln rechnet Home Assistant dort nicht aus",
    );
    expect(bad).not.toContain("limited templates");
  });
});

describe("VersionTargetDialog: rows read again in the open dialog (Session 146, point 3)", () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => {
    document.body.innerHTML = "";
  });

  const isTicked = (wrapper: ReturnType<typeof setup>, id: string) =>
    (wrapper.find(`[data-version-row="${id}"] input`).element as HTMLInputElement).checked;

  it("keeps the ticks the user set; a row that is new starts ticked like at the start", async () => {
    const wrapper = setup("save");
    await wrapper.find('[data-version-row="automation.oben"] input').trigger("change");
    expect(isTicked(wrapper, "automation.oben")).toBe(false);

    const added: TargetRow = {
      entityId: "automation.bad",
      from: 1,
      hints: [{ kind: TARGET_HINT.fits }],
      canPick: true,
    };
    await wrapper.setProps({ rows: [...rows.map((row) => ({ ...row })), added] });

    expect(isTicked(wrapper, "automation.oben")).toBe(false);
    expect(isTicked(wrapper, "automation.keller")).toBe(true);
    expect(isTicked(wrapper, "automation.bad")).toBe(true);
  });

  it("never keeps a tick on a row that cannot be picked any more, always on one that goes along", async () => {
    const wrapper = setup("save");
    await wrapper.find('[data-version-row="automation.oben"] input').trigger("change");

    const [oben, unten, keller] = rows as [TargetRow, TargetRow, TargetRow];
    await wrapper.setProps({
      rows: [{ ...oben, canPick: false, goesAlong: true }, unten, { ...keller, canPick: false }],
    });

    expect(isTicked(wrapper, "automation.oben")).toBe(true);
    expect(isTicked(wrapper, "automation.keller")).toBe(false);
  });

  it("starts fresh when the rows arrive after loading", async () => {
    const wrapper = setup("save");
    await wrapper.find('[data-version-row="automation.oben"] input').trigger("change");

    await wrapper.setProps({ rows: null });
    await wrapper.setProps({ rows: rows.map((row) => ({ ...row })) });

    expect(isTicked(wrapper, "automation.oben")).toBe(true);
  });
});
