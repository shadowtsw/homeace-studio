import { shallowRef } from "vue";

import type { ContextMenuModel } from "@/stores/contextMenuStore";

/**
 * The context menu of a place of an own blueprint (0.17, dummy version 70): the open recipe page
 * sets it while it shows an own blueprint, the one context menu of the studio asks it for keys
 * `place:in:<key>` and `place:fx:<path>`.
 */
export const placeMenu = shallowRef<((id: string) => ContextMenuModel | null) | null>(null);
