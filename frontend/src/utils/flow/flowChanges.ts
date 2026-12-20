import type { ConfigPath, FlowChange } from "@/types/editor";
import { asList } from "@/utils/list";
import { isRecord } from "@/utils/record";

import { getAtPath, setAtPath } from "./configPath";
import { enabledStateOf } from "./enabledState";
import { isSamePlace, landingOf } from "./moveBlock";
import { blockCopy } from "./triggerCopy";

type Config = Record<string, unknown>;

/** A list in the config; HA also allows a single item or nothing where a list is expected. */
function listAt({ config, listPath }: { config: Config; listPath: ConfigPath }): unknown[] {
  const value = getAtPath({ root: config, path: listPath });
  const items = asList(value);

  return [...items];
}

const withList = ({
  config,
  listPath,
  list,
}: {
  config: Config;
  listPath: ConfigPath;
  list: unknown[];
}): Config => setAtPath({ root: config, path: listPath, value: list }) as Config;

export type ApplyFlowChangeOptions = {
  config: Config;
  change: FlowChange;
};

/**
 * Applies one editor change and returns the new config; the given config is not touched.
 * A list that was a single item becomes a real list once its length changes.
 *
 * @example
 * applyFlowChange({ config, change: { type: "move", listPath: ["actions"], from: 2, to: 1 } })
 */
export function applyFlowChange({ config, change }: ApplyFlowChangeOptions): Config {
  switch (change.type) {
    case "set":
      return setAtPath({ root: config, path: change.path, value: change.value }) as Config;

    case "insert":
      return withList({
        config,
        listPath: change.listPath,
        list: [...listAt({ config, listPath: change.listPath }), change.item],
      });

    case "move": {
      const list = listAt({ config, listPath: change.listPath });

      if (change.to < 0 || change.to >= list.length) return config;

      const [item] = list.splice(change.from, 1);
      list.splice(change.to, 0, item);
      return withList({ config, listPath: change.listPath, list });
    }

    case "moveTo":
      return movedTo({ config, change });

    case "duplicate": {
      const { listPath, index } = change;
      const list = listAt({ config, listPath });
      list.splice(index + 1, 0, blockCopy({ block: list[index], listPath }));
      return withList({ config, listPath, list });
    }

    case "remove": {
      const list = listAt({ config, listPath: change.listPath });
      list.splice(change.index, 1);
      return withList({ config, listPath: change.listPath, list });
    }

    case "putBack": {
      const list = listAt({ config, listPath: change.listPath });
      list.splice(change.index, 0, change.item);
      return withList({ config, listPath: change.listPath, list });
    }

    case "toggle": {
      // Through the item's own path, so a single item keeps its shape.
      const path = [...change.listPath, change.index];
      return setAtPath({
        root: config,
        path,
        value: toggledItem(getAtPath({ root: config, path })),
      }) as Config;
    }
  }
}

/**
 * A block leaves its list and goes into another one (or another place of its own). Into itself,
 * to where it is, or from a place that holds nothing: the config stays as it is.
 */
function movedTo({
  config,
  change,
}: {
  config: Config;
  change: Extract<FlowChange, { type: "moveTo" }>;
}): Config {
  const landing = landingOf(change);
  if (!landing || isSamePlace(change)) return config;

  const source = listAt({ config, listPath: change.from.listPath });
  if (change.from.index < 0 || change.from.index >= source.length) return config;
  const [item] = source.splice(change.from.index, 1);
  const without = withList({ config, listPath: change.from.listPath, list: source });

  const target = listAt({ config: without, listPath: landing.listPath });
  const index = Math.min(Math.max(landing.index, 0), target.length);
  target.splice(index, 0, item);
  const moved = withList({ config: without, listPath: landing.listPath, list: target });
  // A place that cannot take it (a text where a list would go): the block stays where it was
  const arrived = listAt({ config: moved, listPath: landing.listPath });
  return arrived.length === target.length ? moved : config;
}

/**
 * `enabled: false` disables a block in HA; enabling removes the key again. An item that is no
 * mapping (the short form of a template condition, a list in a list) has no room for it, and a
 * formula there is not replaced: both stay as they are, the menu says why (0.17.0, G3).
 */
function toggledItem(item: unknown): unknown {
  if (!isRecord(item)) return item;

  const state = enabledStateOf(item.enabled);
  if (state === "formula") return item;
  if (state === "on") return { ...item, enabled: false };

  const { enabled: _enabled, ...rest } = item;
  return rest;
}
