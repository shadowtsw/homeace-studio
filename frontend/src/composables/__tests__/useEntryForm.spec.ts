import { describe, expect, it } from "vitest";
import { nextTick, ref } from "vue";

import { useEntryForm } from "@/composables/useEntryForm";
import type { Entry, EntryChanges } from "@/types/entry";

const LAMP = {
  entityId: "light.lamp",
  kind: "helper",
  domain: "light",
  name: "Lamp",
  icon: null,
  categoryId: null,
  categoryPath: null,
  labels: [],
  area: null,
  state: "on",
  isDisabled: false,
  isHidden: false,
  isInRegistry: true,
  haPage: null,
  isFavorite: false,
  note: null,
} as unknown as Entry;

const KITCHEN = { areaId: "kitchen", name: "Kitchen" } as Entry["area"];

/** The form on the lamp; `sent` collects what each "Speichern" sent. */
async function formOn(entry: Entry = LAMP) {
  const current = ref<Entry>({ ...entry });
  const sent: EntryChanges[] = [];
  const form = useEntryForm({ entry: current, onSave: (changes) => sent.push(changes) });
  await nextTick();

  /** A new entry object from HA (live update), with these differences. */
  const update = async (changes: Partial<Entry> = {}) => {
    current.value = { ...current.value, ...changes };
    await nextTick();
  };

  return { form, sent, update };
}

describe("useEntryForm: what the form takes over after saving", () => {
  it("takes the saved entry over, so nothing is left to save", async () => {
    const { form, update } = await formOn();
    form.icon.value = "mdi:lamp";
    form.save();
    await update({ icon: "mdi:lamp" });

    expect(form.icon.value).toBe("mdi:lamp");
    expect(form.isDirty.value).toBe(false);
  });

  it("keeps what is typed after a save HA refused, when something else changes in HA", async () => {
    // HA refuses the area: nothing changes, so no entry comes back for this save
    const { form, sent, update } = await formOn();
    form.areaId.value = "kitchen";
    form.save();
    form.icon.value = "mdi:floor-lamp";
    await update({ state: "off" }); // something else, from elsewhere

    expect([form.areaId.value, form.icon.value]).toEqual(["kitchen", "mdi:floor-lamp"]);
    form.save();
    expect(sent[sent.length - 1]).toEqual({ areaId: "kitchen", icon: "mdi:floor-lamp" });
  });

  it("keeps what is typed while the saved entry arrives late, and only sends that next", async () => {
    const { form, sent, update } = await formOn();
    form.icon.value = "mdi:lamp";
    form.save();
    form.areaId.value = "kitchen"; // typed on before HA answered
    await update({ icon: "mdi:lamp" }); // the saved one, late

    expect([form.icon.value, form.areaId.value]).toEqual(["mdi:lamp", "kitchen"]);
    form.save();
    expect(sent[sent.length - 1]).toEqual({ areaId: "kitchen" });
  });

  it("a field HA refused stays as picked and still to save; what HA took is saved", async () => {
    // Area refused (the message says why), icon taken
    const { form, sent, update } = await formOn();
    form.areaId.value = "kitchen";
    form.icon.value = "mdi:lamp";
    form.save();
    await update({ icon: "mdi:lamp" });

    expect([form.icon.value, form.areaId.value]).toEqual(["mdi:lamp", "kitchen"]);
    form.save();
    expect(sent[sent.length - 1]).toEqual({ areaId: "kitchen" });
    form.reset();
    expect([form.areaId.value, form.isDirty.value]).toEqual([null, false]);
  });

  it("a save in two answers from HA ends with nothing left to save", async () => {
    const { form, update } = await formOn();
    form.name.value = "Desk lamp";
    form.areaId.value = "kitchen";
    form.save();
    await update({ name: "Desk lamp" });
    await update({ area: KITCHEN });

    expect(form.isDirty.value).toBe(false);
  });

  it("a ticked label stays, and a label set elsewhere meanwhile is not taken away", async () => {
    const { form, sent, update } = await formOn({
      ...LAMP,
      labels: [{ labelId: "a", name: "A" }] as Entry["labels"],
    });
    form.labelIds.value = ["a", "mine"];
    await update({
      labels: [
        { labelId: "a", name: "A" },
        { labelId: "theirs", name: "T" },
      ] as Entry["labels"],
    });

    expect(form.labelIds.value).toEqual(["a", "theirs", "mine"]);
    form.save();
    expect(sent[sent.length - 1]).toEqual({ labelIds: ["a", "theirs", "mine"] });
  });

  it("after „Zurücksetzen“ the saved entry is shown, not counted as a change", async () => {
    const { form, update } = await formOn();
    form.icon.value = "mdi:lamp";
    form.save();
    form.reset();
    await update({ icon: "mdi:lamp" });

    expect(form.icon.value).toBe("mdi:lamp");
    expect(form.isDirty.value).toBe(false);
  });

  it("a name HA trims comes back without spaces and nothing is left to save", async () => {
    const { form, update } = await formOn();
    form.name.value = "  Desk lamp ";
    form.save();
    await update({ name: "Desk lamp" });

    expect([form.name.value, form.isDirty.value]).toEqual(["Desk lamp", false]);
  });

  it("a cleared icon shows the entity's own icon from HA and nothing is left to save", async () => {
    const { form, update } = await formOn({ ...LAMP, icon: "mdi:desk-lamp" });
    form.icon.value = "";
    form.save();
    await update({ icon: "mdi:lightbulb" }); // the icon the entity reports itself

    expect([form.icon.value, form.isDirty.value]).toEqual(["mdi:lightbulb", false]);
  });

  it("a cleared name shows the name HA falls back to and nothing is left to save", async () => {
    const { form, update } = await formOn({ ...LAMP, name: "Desk lamp" });
    form.name.value = "";
    form.save();
    await update({ name: "Lamp" }); // the integration's name

    expect([form.name.value, form.isDirty.value]).toEqual(["Lamp", false]);
  });

  it("typing on in the same field while the save is on its way keeps the new typing", async () => {
    const { form, sent, update } = await formOn();
    form.name.value = "Desk lamp";
    form.save();
    form.name.value = "Desk lamp 2";
    await update({ name: "Desk lamp" }); // the saved one, late

    expect([form.name.value, form.isDirty.value]).toEqual(["Desk lamp 2", true]);
    form.save();
    expect(sent[sent.length - 1]).toEqual({ name: "Desk lamp 2" });
  });

  it("a field nobody touched shows what changed elsewhere", async () => {
    const { form, update } = await formOn();
    form.icon.value = "mdi:lamp";
    await update({ name: "Renamed in the list", area: KITCHEN });

    expect([form.name.value, form.areaId.value, form.icon.value]).toEqual([
      "Renamed in the list",
      "kitchen",
      "mdi:lamp",
    ]);
  });

  it("without saving, a live update keeps what is typed and does not undo HA's change", async () => {
    const { form, sent, update } = await formOn();
    form.icon.value = "mdi:lamp";
    await update({ area: KITCHEN }); // dragged onto an area elsewhere

    expect(form.icon.value).toBe("mdi:lamp");
    form.save();
    expect(sent[sent.length - 1]).toEqual({ icon: "mdi:lamp" });
  });

  it("a name HA keeps with a blank at its edge is no change and is never sent on the side", async () => {
    const { form, sent, update } = await formOn({ ...LAMP, name: "Lamp ", icon: "mdi:lamp " });

    expect(form.isDirty.value).toBe(false);
    form.areaId.value = "kitchen";
    form.save();
    expect(sent).toEqual([{ areaId: "kitchen" }]);

    form.reset();
    await update({ name: "Desk lamp", icon: "mdi:desk-lamp" }); // untouched: follows HA
    expect([form.name.value, form.icon.value]).toEqual(["Desk lamp", "mdi:desk-lamp"]);
  });
});

describe("useEntryForm: changed in HA meanwhile (Fund 153)", () => {
  it("says so for a typed name HA has another one for, and no longer once typed back", async () => {
    const { form, update } = await formOn();
    form.name.value = "Mine";
    await update({ name: "Theirs" });

    expect(form.isOvertakenInHa.value).toBe(true);
    form.name.value = "Theirs";
    await nextTick();
    expect(form.isOvertakenInHa.value).toBe(false);
  });

  it("stays quiet for a field the user left alone, and for the own save coming back", async () => {
    const { form, update } = await formOn();
    form.icon.value = "mdi:lamp";
    await update({ name: "Theirs" });
    form.save();
    await update({ icon: "mdi:lamp" });

    expect(form.isOvertakenInHa.value).toBe(false);
  });

  it("takes the hint back once the own save is in HA", async () => {
    const { form, update } = await formOn();
    form.name.value = "Mine";
    await update({ name: "Theirs" });
    form.save();
    await update({ name: "Mine" });

    expect(form.isDirty.value).toBe(false);
    expect(form.isOvertakenInHa.value).toBe(false);
  });

  it("does not take the own save for a change elsewhere when the user typed on", async () => {
    const { form, update } = await formOn();
    form.name.value = "Mine";
    form.save();
    form.name.value = "Mine too";
    await update({ name: "Mine" });

    expect(form.name.value).toBe("Mine too");
    expect(form.isOvertakenInHa.value).toBe(false);
    await update({ name: "Theirs" }); // now it is one
    expect(form.isOvertakenInHa.value).toBe(true);
  });
});
