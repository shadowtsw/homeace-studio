import { describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";

import type { EntityChanges, EntityProperties } from "@/types/entity";

import { useEntityForm } from "../useEntityForm";

function properties(overrides: Partial<EntityProperties> = {}): EntityProperties {
  return {
    entityId: "light.hall",
    domain: "light",
    isInRegistry: true,
    name: null,
    originalName: "Hall",
    displayName: "Hall",
    icon: null,
    originalIcon: null,
    deviceId: null,
    deviceName: null,
    deviceAreaId: null,
    deviceEntityCount: 0,
    areaId: null,
    hasOwnName: true,
    labelIds: [],
    aliases: [],
    isHidden: false,
    hiddenBy: null,
    isDisabled: false,
    disabledBy: null,
    canEnable: true,
    display: {
      deviceClass: null,
      isDeviceClassChanged: false,
      deviceClassChoices: [],
      unit: null,
      unitChoices: [],
      precision: null,
      suggestedPrecision: null,
      canSetPrecision: false,
    },
    isFavorite: false,
    note: null,
    ...overrides,
  };
}

/** An answer that arrives only when the test says so. */
function later<T>(): { promise: Promise<T>; arrive: (value: T) => void } {
  let arrive!: (value: T) => void;
  const promise = new Promise<T>((resolve) => (arrive = resolve));
  return { promise, arrive };
}

describe("useEntityForm", () => {
  it("takes over HA's answer to its own save, not another message meanwhile", async () => {
    const source = ref(properties());
    const answer = later<EntityProperties | null>();
    const onSave = vi.fn<(changes: EntityChanges) => Promise<EntityProperties | null>>(
      () => answer.promise,
    );
    const form = useEntityForm({ properties: source, onSave });

    form.name.value = "Flur";
    const saving = form.save();
    expect(onSave).toHaveBeenCalledWith({ name: "Flur" });

    // Someone else's change arrives first: the form keeps "Flur"
    source.value = properties({ icon: "mdi:lamp" });
    await nextTick();
    expect(form.name.value).toBe("Flur");

    answer.arrive(properties({ name: "Flur", displayName: "Flur" }));
    await saving;
    expect(form.name.value).toBe("Flur");
    expect(form.isEdited.value).toBe(false);
  });

  it("keeps what was typed when HA refused the save", async () => {
    const source = ref(properties());
    const form = useEntityForm({ properties: source, onSave: () => Promise.resolve(null) });

    form.name.value = "Flur";
    await form.save();

    expect(form.name.value).toBe("Flur");
    expect(form.isEdited.value).toBe(true);
  });

  it("keeps typing on while saving, compared with what HA has then", async () => {
    const source = ref(properties());
    const answer = later<EntityProperties | null>();
    const form = useEntityForm({ properties: source, onSave: () => answer.promise });

    form.name.value = "Flur";
    const saving = form.save();
    form.name.value = "Flur oben";
    answer.arrive(properties({ name: "Flur" }));
    await saving;

    expect(form.name.value).toBe("Flur oben");
    expect(form.isEdited.value).toBe(true);
  });

  it("follows news from HA while nobody edits", async () => {
    const source = ref(properties());
    const form = useEntityForm({ properties: source, onSave: () => Promise.resolve(null) });

    source.value = properties({ name: "Diele" });
    await nextTick();

    expect(form.name.value).toBe("Diele");
  });

  it("a name HA keeps with a blank at its edge is no change", async () => {
    const source = ref(properties({ name: "Hall ", displayName: "Hall " }));
    const form = useEntityForm({ properties: source, onSave: () => Promise.resolve(null) });
    await nextTick();

    expect(form.isEdited.value).toBe(false);
  });
});

describe("useEntityForm: HA has something newer in an edited field (Fund 144)", () => {
  const setup = () => {
    const source = ref(properties({ name: "Lampe", labelIds: ["a"] }));
    const form = useEntityForm({ properties: source, onSave: () => Promise.resolve(null) });
    return { source, form };
  };

  it("says so once the name typed over is another one by now, until it is reset", async () => {
    const { source, form } = setup();
    form.name.value = "Lampe 2";
    expect(form.isOvertakenInHa.value).toBe(false);

    source.value = properties({ name: "Stehlampe", labelIds: ["a"] });
    await nextTick();
    expect(form.name.value).toBe("Lampe 2");
    expect(form.isOvertakenInHa.value).toBe(true);

    form.reset();
    expect(form.name.value).toBe("Stehlampe");
    expect(form.isOvertakenInHa.value).toBe(false);
  });

  it("not for a field nobody edited, for what was typed anyway, or for labels (they are added)", async () => {
    const { source, form } = setup();
    form.name.value = "Lampe 2";
    form.labelIds.value = ["a", "b"];

    source.value = properties({ name: "Lampe", icon: "mdi:lamp", areaId: "bad", labelIds: ["c"] });
    await nextTick();
    expect(form.isOvertakenInHa.value).toBe(false);
    source.value = properties({ name: "Lampe 2" });
    await nextTick();
    expect(form.isOvertakenInHa.value).toBe(false);
  });
});
