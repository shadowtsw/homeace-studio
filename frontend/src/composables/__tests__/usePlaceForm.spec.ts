import { describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";

import { usePlaceForm, type PlaceChanges, type PlaceValues } from "../usePlaceForm";

function setup(start: PlaceValues = { folder: "Haus", areaId: "kitchen" }) {
  const id = ref("light.hall");
  const values = ref<PlaceValues>(start);
  const onSave = vi.fn<(changes: PlaceChanges) => void>();
  const form = usePlaceForm({ id, values, onSave });
  return { id, values, onSave, form };
}

describe("usePlaceForm", () => {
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
    const { form, id, values } = setup();
    form.folder.value = "Keller";

    form.reset();
    expect(form.folder.value).toBe("Haus");

    form.areaId.value = "hall";
    id.value = "light.porch";
    values.value = { folder: "", areaId: null };
    await nextTick();

    expect(form.folder.value).toBe("");
    expect(form.areaId.value).toBe(null);
    expect(form.isEdited.value).toBe(false);
  });
});
