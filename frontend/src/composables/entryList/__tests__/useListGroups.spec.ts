import { describe, expect, it } from "vitest";
import { computed, nextTick, ref } from "vue";

import { CATEGORY_FILTER } from "@/constants/entries";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";

import { useListGroups } from "../useListGroups";

const entry = (entityId: string, categoryPath: string | null) =>
  ({ entityId, categoryPath }) as unknown as Entry;

/** "Alle" with two folders: both start closed, as an overview. */
function setup() {
  const search = ref("");
  const groups = useListGroups({
    entries: ref([entry("automation.bad", "Bad"), entry("automation.flur", "Flur")]),
    entities: ref([]),
    category: ref<string>(CATEGORY_FILTER.all),
    selectedEntityId: ref(null),
    isSearching: computed(() => search.value !== ""),
    search,
  });
  const open = () =>
    groups.groups.value.filter((group) => groups.isOpen(group)).map((group) => group.path);
  const group = (path: string) => groups.groups.value.find((item) => item.path === path)!;
  return { search, groups, open, group };
}

describe("useListGroups: groups while searching (0.17-Fund 9)", () => {
  it("opens every group when a search starts, and each can be closed again", async () => {
    const { search, groups, open, group } = setup();
    expect(open()).toEqual([]);

    search.value = "a";
    await nextTick();
    expect(open()).toEqual(["Bad", "Flur"]);

    groups.toggleGroup(group("Bad"));
    expect(open()).toEqual(["Flur"]);
    // The arrow keys and ticking follow what is open
    expect(groups.openEntries.value.map((item) => item.entityId)).toEqual(["automation.flur"]);
  });

  it("opens all again when the search text changes", async () => {
    const { search, groups, open, group } = setup();
    search.value = "a";
    await nextTick();
    groups.toggleGroup(group("Bad"));

    search.value = "ba";
    await nextTick();

    expect(open()).toEqual(["Bad", "Flur"]);
  });

  it("brings back the groups as they were before the search once it is cleared", async () => {
    const { search, groups, open, group } = setup();
    groups.toggleGroup(group("Flur"));
    expect(open()).toEqual(["Flur"]);

    search.value = "a";
    await nextTick();
    groups.toggleGroup(group("Flur"));
    groups.toggleGroup(group("Bad"));
    expect(open()).toEqual([]);

    search.value = "";
    await nextTick();

    expect(open()).toEqual(["Flur"]);
  });
});

describe("useListGroups: the button names the open entity behind “Weitere … anzeigen”", () => {
  const entity = (index: number) =>
    ({ entityId: `sensor.s${index}`, name: `Sensor ${index}`, categoryPath: null }) as EntityOption;

  function bigHouse(selected: string | null) {
    return useListGroups({
      entries: ref([]),
      entities: ref(Array.from({ length: 400 }, (_, index) => entity(index))),
      category: ref<string>(CATEGORY_FILTER.all),
      selectedEntityId: ref(selected),
      isSearching: ref(false),
      search: ref(""),
    });
  }

  it("names it while it is hidden, and stops once its page is shown", () => {
    const list = bigHouse("sensor.s300");
    const group = list.groups.value[0]!;
    expect(list.hiddenOpenName(group)).toBe("Sensor 300");

    list.showMoreEntities(group);
    expect(list.hiddenOpenName(group)).toBe("Sensor 300");
    list.showMoreEntities(group);
    expect(list.hiddenOpenName(group)).toBeNull();
  });

  it("names nothing for a row in the page or without an open entity", () => {
    const inPage = bigHouse("sensor.s10");
    expect(inPage.hiddenOpenName(inPage.groups.value[0]!)).toBeNull();
    const none = bigHouse(null);
    expect(none.hiddenOpenName(none.groups.value[0]!)).toBeNull();
  });
});
