import { describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";

import { useRequiredFields } from "@/composables/forms/useRequiredFields";

function form() {
  const name = ref("");
  const min = ref("");
  const nameInput = { focus: vi.fn<() => void>() } as unknown as HTMLElement;
  const required = useRequiredFields(() => [
    {
      key: "name",
      label: "Name",
      isEmpty: name.value.trim() === "",
      focusTarget: () => nameInput,
    },
    { key: "min", label: "Minimum", isEmpty: min.value === "" },
  ]);

  return { name, min, nameInput, required };
}

describe("useRequiredFields", () => {
  it("marks nothing before a click asks for it", () => {
    const { required } = form();

    expect(required.isComplete.value).toBe(false);
    expect(required.isMarked("name")).toBe(false);
    expect(required.openLabels.value).toEqual([]);
  });

  it("on a click marks every empty field, names them and puts the cursor into the first", async () => {
    const { required, nameInput } = form();

    expect(required.check()).toBe(false);
    await nextTick();

    expect(required.isMarked("name")).toBe(true);
    expect(required.isMarked("min")).toBe(true);
    expect(required.openLabels.value).toEqual(["Name", "Minimum"]);
    expect(nameInput.focus).toHaveBeenCalledOnce();
  });

  it("takes the outline away as soon as the field is filled", () => {
    const { required, name } = form();
    required.check();

    name.value = "Licht";

    expect(required.isMarked("name")).toBe(false);
    expect(required.isMarked("min")).toBe(true);
    expect(required.openLabels.value).toEqual(["Minimum"]);
  });

  it("lets the save through once everything is filled, and forgets the marks", () => {
    const { required, name, min } = form();
    required.check();
    name.value = "Licht";
    min.value = "0";

    expect(required.check()).toBe(true);
    name.value = "";
    expect(required.isMarked("name")).toBe(false);
  });

  it("forgets the marks on reset", () => {
    const { required } = form();
    required.check();
    required.reset();

    expect(required.isMarked("name")).toBe(false);
    expect(required.openLabels.value).toEqual([]);
  });
});
