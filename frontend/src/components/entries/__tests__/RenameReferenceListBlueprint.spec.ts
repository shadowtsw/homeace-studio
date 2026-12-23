// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { EntityReference } from "@/services/renameService";

import RenameReferenceList from "../RenameReferenceList.vue";

const flow = (more: Partial<EntityReference>): EntityReference => ({
  entityId: "automation.film",
  name: "Filmabend",
  kind: "automation",
  count: 1,
  isEditable: true,
  ...more,
});

function rowsOf(references: EntityReference[]) {
  const wrapper = mount(RenameReferenceList, {
    props: { references, draftCounts: {} },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  return wrapper.findAll(".rename-refs li").map((row) => row.text());
}

beforeEach(() => {
  setActivePinia(createPinia());
});

// Counter-review of Session 149, Fund 1: such a row said "eine Stelle", and nothing was written
describe("RenameReferenceList: the blueprint file names the ID itself", () => {
  const blueprint = { path: "homeace/movie_night.yaml", name: "Movie night", count: 1 };

  it("says where the ID stands and that it is the user's to change, not a count to rewrite", () => {
    const [row] = rowsOf([flow({ isEditable: false, blueprint })]);

    expect(row).toContain("eine Stelle in der Blueprint „Movie night“: bitte dort selbst anpassen");
    expect(row).not.toContain("automations.yaml");
    expect(row).not.toMatch(/^Filmabend\s*eine Stelle$/);
  });

  it("says both for a flow whose own values name the ID too", () => {
    const [row] = rowsOf([flow({ count: 2, blueprint: { ...blueprint, count: 3 } })]);

    expect(row).toContain("2 Stellen");
    expect(row).toContain("3 Stellen in der Blueprint „Movie night“: bitte dort selbst anpassen");
  });

  it("leaves the other rows as they were", () => {
    const rows = rowsOf([
      flow({}),
      flow({ entityId: "automation.paket", name: "Paket", isEditable: false }),
    ]);

    expect(rows[0]).toContain("eine Stelle");
    expect(rows[0]).not.toContain("Blueprint");
    expect(rows[1]).toContain("bitte selbst anpassen (liegt nicht in automations.yaml");
  });
});

// Fund 116: a disabled automation from a package was missing in the dialog without a word
describe("RenameReferenceList: a flow HomeAce could not read", () => {
  it("says that it is not readable and the user's to check, not a place count", () => {
    const [row] = rowsOf([
      flow({ name: "Paket aus", count: 0, isEditable: false, isUnread: true }),
    ]);

    expect(row).toContain("Paket aus");
    expect(row).toContain("deaktiviert und für HomeAce nicht lesbar: bitte selbst prüfen");
    expect(row).not.toContain("Stelle");
    expect(row).not.toContain("bitte selbst anpassen");
  });
});
