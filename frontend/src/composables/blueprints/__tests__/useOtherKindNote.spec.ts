// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { defineComponent, ref, type ComputedRef } from "vue";
import { createI18n } from "vue-i18n";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { russianPluralRule } from "@/i18n/pluralRules";
import de from "@/locales/de";
import ru from "@/locales/ru";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";
import type { FillCandidates, FillRow } from "@/utils/blueprints/fillCandidates";

import { useOtherKindNote } from "../useOtherKindNote";

/**
 * Owner 26.12. (2b): the search found only things of another domain ("cpu" in "Bewegungsmelder"),
 * which the list leaves out; a grey line under the search says why.
 */

const field = (filter: object, multiple = false): Ingredient =>
  ({
    key: "motion",
    name: "Melder",
    description: "",
    selector: { kind: "entity", options: { filter, ...(multiple ? { multiple } : {}) } },
    field: "thing",
    role: "required",
    section: null,
    default: null,
  }) as unknown as Ingredient;
const motion = field({ domain: "binary_sensor", device_class: "motion" });

const row = (id: string, name: string): FillRow => ({
  id,
  name,
  areaId: null,
  folder: null,
  isDevice: false,
});
const cpu = row("sensor.cpu", "CPU Temperature");
const lamp = row("light.desk", "Desk lamp");
const hall = row("binary_sensor.hall", "Hall");

const found = (more: Partial<FillCandidates>): FillCandidates => ({
  here: [],
  loose: [],
  others: [],
  otherKind: [],
  fitCount: 0,
  ...more,
});

function noteOf({
  ingredient = motion,
  candidates,
  search = "cpu",
  locale = "de",
}: {
  ingredient?: Ingredient;
  candidates: FillCandidates;
  search?: string;
  locale?: "de" | "ru";
}) {
  useLookupsStore().entities = [
    { entityId: "sensor.cpu", domain: "sensor", deviceClass: "temperature" },
  ] as unknown as EntityOption[];
  const seen: { note?: ComputedRef<string | null> } = {};
  mount(
    defineComponent({
      setup() {
        seen.note = useOtherKindNote({
          ingredient: ref(ingredient),
          candidates: ref(candidates),
          search: ref(search),
        });
        return {};
      },
      template: "<div />",
    }),
    {
      global: {
        plugins: [
          createI18n({
            legacy: false,
            locale,
            messages: { de, ru },
            pluralRules: { ru: russianPluralRule },
          }),
        ],
      },
    },
  );
  return seen.note?.value ?? null;
}

describe("the line under the search for another domain (owner 26.12.)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("names the hit, what it is and what the field asks for", () => {
    expect(noteOf({ candidates: found({ otherKind: [cpu] }) })).toBe(
      "„CPU Temperature“ ist ein Temperatursensor, gesucht ist ein Bewegungsmelder.",
    );
  });

  it("several hits: the first name and how many more", () => {
    expect(noteOf({ candidates: found({ otherKind: [cpu, lamp] }) })).toBe(
      "„CPU Temperature“ und 1 weiterer Treffer sind von anderer Art, gesucht ist ein Bewegungsmelder.",
    );
    expect(noteOf({ candidates: found({ otherKind: [cpu, lamp, lamp] }) })).toBe(
      "„CPU Temperature“ und 2 weitere Treffer sind von anderer Art, gesucht ist ein Bewegungsmelder.",
    );
  });

  it("a field without a word for its things says its name", () => {
    const any = field({ domain: ["binary_sensor", "sensor"] });
    expect(noteOf({ ingredient: any, candidates: found({ otherKind: [lamp] }) })).toBe(
      "„Desk lamp“ passt nicht zu „Melder“.",
    );
  });

  it("a domain without a word: of another kind", () => {
    const other = row("update.robot", "Robot");
    expect(noteOf({ candidates: found({ otherKind: [other] }) })).toBe(
      "„Robot“ ist von anderer Art, gesucht ist ein Bewegungsmelder.",
    );
  });

  it("says nothing without a search, or when something fitting is shown", () => {
    expect(noteOf({ candidates: found({ otherKind: [cpu] }), search: " " })).toBeNull();
    expect(noteOf({ candidates: found({ otherKind: [cpu], here: [hall] }) })).toBeNull();
    expect(noteOf({ candidates: found({ otherKind: [cpu], loose: [hall] }) })).toBeNull();
    expect(noteOf({ candidates: found({}) })).toBeNull();
  });

  it("Russian has its three plural forms", () => {
    const many = Array.from({ length: 6 }, () => lamp);
    expect(noteOf({ candidates: found({ otherKind: [cpu, ...many] }), locale: "ru" })).toContain(
      "и ещё 6 результатов",
    );
    expect(noteOf({ candidates: found({ otherKind: [cpu, lamp, lamp] }), locale: "ru" })).toContain(
      "и ещё 2 результата",
    );
  });
});
