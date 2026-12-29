import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";

import { useAreasStore } from "@/stores/areasStore";
import type { Area } from "@/types/entry";

import { NEW_AREA, usePlaceForm, type PlaceChanges, type PlaceValues } from "../usePlaceForm";

function setup(start: PlaceValues = { folder: "Haus", areaId: "kitchen" }) {
  const of = ref({ entityId: "light.hall" });
  const values = ref<PlaceValues>(start);
  const onSave = vi.fn<(changes: PlaceChanges) => void>();
  const form = usePlaceForm({ of, values, onSave });
  return { of, values, onSave, form };
}

describe("usePlaceForm", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('opens the area dialog for "+ Neuer Bereich …" and picks the new area once it exists', async () => {
    const { form } = setup();
    const areas = useAreasStore();

    form.areaId.value = NEW_AREA;
    await nextTick();

    expect(form.areaId.value).toBe("kitchen");
    expect(areas.draft).not.toBeNull();

    areas.draft?.onCreated?.({ areaId: "pool", name: "Pool" } as Area);

    expect(form.areaId.value).toBe("pool");
    expect(form.isEdited.value).toBe(true);
  });

  it("is filled from HA and unchanged at first", () => {
    const { form } = setup();

    expect(form.folder.value).toBe("Haus");
    expect(form.areaId.value).toBe("kitchen");
    expect(form.isEdited.value).toBe(false);
  });

  it("sends only what the user changed, the folder cleaned up", async () => {
    const { form, onSave } = setup();
    form.folder.value = " Haus / Pool/ ";

    await form.save();

    expect(onSave).toHaveBeenCalledWith({ categoryPath: "Haus/Pool" });
  });

  it("sends an emptied folder as null: out of every folder", async () => {
    const { form, onSave } = setup();
    form.folder.value = "";
    form.areaId.value = null;

    await form.save();

    expect(onSave).toHaveBeenCalledWith({ categoryPath: null, areaId: null });
  });

  it("does not save when nothing changed", async () => {
    const { form, onSave } = setup();
    form.folder.value = "Haus/";

    expect(form.isEdited.value).toBe(false);
    await form.save();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("follows HA where the user did not pick, keeps what they picked", async () => {
    const { form, values } = setup();
    form.areaId.value = "hall";

    // Dragged to another folder in the list meanwhile
    values.value = { folder: "Garten", areaId: "kitchen" };
    await nextTick();

    expect(form.folder.value).toBe("Garten");
    expect(form.areaId.value).toBe("hall");
    expect(form.isEdited.value).toBe(true);
  });

  it("is unchanged again once HA has what was saved", async () => {
    const { form, values } = setup();
    form.folder.value = "Haus/Pool ";
    await form.save();

    values.value = { folder: "Haus/Pool", areaId: "kitchen" };
    await nextTick();

    expect(form.folder.value).toBe("Haus/Pool");
    expect(form.isEdited.value).toBe(false);
  });

  it("starts anew for another entity, and Zurücksetzen drops the picks", async () => {
    const { form, of, values } = setup();
    form.folder.value = "Keller";

    form.reset();
    expect(form.folder.value).toBe("Haus");

    form.areaId.value = "hall";
    of.value = { entityId: "light.porch" };
    values.value = { folder: "", areaId: null };
    await nextTick();

    expect(form.folder.value).toBe("");
    expect(form.areaId.value).toBe(null);
    expect(form.isEdited.value).toBe(false);
  });

  it("takes a folder HA keeps as „Haus / Terrasse“ as it is: no change, and never sent on the side", async () => {
    const { form, onSave } = setup({ folder: "Haus / Terrasse", areaId: "kitchen" });

    expect(form.folder.value).toBe("Haus / Terrasse");
    expect(form.isEdited.value).toBe(false);
    form.areaId.value = "hall";
    await form.save();
    expect(onSave).toHaveBeenCalledWith({ areaId: "hall" });
  });

  it("moves an entry from „Haus / Terrasse“ to „Haus/Terrasse“, two folders of HA (Session 273 S2)", async () => {
    const { form, values, onSave } = setup({ folder: "Haus / Terrasse", areaId: "kitchen" });

    // Only a blank typed behind it is no other folder
    form.folder.value = "Haus / Terrasse ";
    expect(form.isEdited.value).toBe(false);
    form.folder.value = "Haus/Terrasse";
    // What HA changes elsewhere meanwhile does not take the pick away
    values.value = { folder: "Haus / Terrasse", areaId: "hall" };
    await nextTick();
    expect(form.isEdited.value).toBe(true);
    await form.save();
    expect(onSave).toHaveBeenCalledExactlyOnceWith({ categoryPath: "Haus/Terrasse" });

    values.value = { folder: "Haus/Terrasse", areaId: "hall" };
    await nextTick();
    expect(form.isEdited.value).toBe(false);
  });

  it("an untouched „Haus / Terrasse“ follows HA to another folder", async () => {
    const { form, values } = setup({ folder: "Haus / Terrasse", areaId: "kitchen" });

    values.value = { folder: "Garten", areaId: "kitchen" };
    await nextTick();

    expect(form.folder.value).toBe("Garten");
    expect(form.isEdited.value).toBe(false);
  });
});

describe("usePlaceForm: HA has something newer in a picked field (Fund 144)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("says so for a folder or an area given elsewhere meanwhile, also after another pick", async () => {
    const { values, form } = setup();
    form.areaId.value = "pool";
    await nextTick();
    values.value = { folder: "Haus", areaId: "bath" };
    await nextTick();
    expect(form.isOvertakenInHa.value).toBe(true);

    form.areaId.value = "garage";
    await nextTick();
    expect(form.isOvertakenInHa.value).toBe(true);

    form.reset();
    expect(form.areaId.value).toBe("bath");
    expect(form.isOvertakenInHa.value).toBe(false);
  });

  it("not for a field nobody picked, nor for the own save coming back", async () => {
    const { values, form } = setup();
    form.areaId.value = "pool";
    await nextTick();
    values.value = { folder: "Garten", areaId: "kitchen" };
    await nextTick();
    expect(form.isOvertakenInHa.value).toBe(false);

    await form.save();
    values.value = { folder: "Garten", areaId: "pool" };
    await nextTick();
    expect(form.isOvertakenInHa.value).toBe(false);
  });

  it("no more once the pick is what HA has: the next one is made knowing it", async () => {
    const { values, form } = setup();
    form.areaId.value = "pool";
    await nextTick();
    values.value = { folder: "Haus", areaId: "bath" };
    await nextTick();
    form.areaId.value = "bath";
    await nextTick();
    form.areaId.value = "pool";
    await nextTick();

    expect(form.isOvertakenInHa.value).toBe(false);
  });
});
