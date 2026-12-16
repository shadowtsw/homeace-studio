// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import { emptyRecipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { useOwnBlueprintStore, type OwnDraft } from "@/stores/ownBlueprintStore";

import OwnIdentityCard from "../OwnIdentityCard.vue";

function mountCard() {
  const draft = useOwnBlueprintStore().draftFor(
    { domain: "automation", path: "homeace/door.yaml" },
    { ...emptyRecipe(), name: "Door left open" },
  );
  const wrapper = mount(OwnIdentityCard, {
    props: { draft },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  return {
    wrapper,
    draft: () => useOwnBlueprintStore().drafts[`automation:homeace/door.yaml`] as OwnDraft,
  };
}

describe("OwnIdentityCard (0.17, owner 11.12., sharing question A)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("has name, explanation, author and source; author and source start empty", () => {
    const { wrapper } = mountCard();

    expect((wrapper.get("[data-own-name]").element as HTMLInputElement).value).toBe(
      "Door left open",
    );
    expect((wrapper.get("[data-own-author]").element as HTMLInputElement).value).toBe("");
    expect((wrapper.get("[data-own-source]").element as HTMLInputElement).value).toBe("");
    expect(wrapper.get("[data-own-author]").attributes("maxlength")).toBe("200");
  });

  it("puts typed text into the draft", async () => {
    const { wrapper, draft } = mountCard();

    await wrapper.get("[data-own-author]").setValue("Anna");

    expect(draft().recipe.author).toBe("Anna");
  });

  it("names what is cut off a source before saving, and refuses anything but http(s)", async () => {
    const { wrapper } = mountCard();
    const source = wrapper.get("[data-own-source]");

    await source.setValue("https://example.org/door.yaml?token=abc");
    expect(wrapper.text()).toContain("Gespeichert wird: https://example.org/door.yaml");
    expect(source.attributes("aria-invalid")).toBeUndefined();

    // http too (owner 15.12.: one rule for every source link)
    await source.setValue("http://example.org/door.yaml");
    expect(source.attributes("aria-invalid")).toBeUndefined();

    await source.setValue("ftp://example.org/door.yaml");
    expect(source.attributes("aria-invalid")).toBe("true");
    expect(wrapper.text()).toContain("Die Quelle muss ein Link mit http:// oder https:// sein.");
  });
});
