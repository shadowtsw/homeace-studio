/** Puts an entity at the end of a place for own steps; its choices may ask first. */
export type SlotAppend = (entityId: string) => void;

export type SlotEnds = {
  /** The lane of a place in the flow (`SlotLane`); the answer forgets it again. */
  registerLane: (key: string, append: SlotAppend) => () => void;
  /** The tile of a place (`SlotTileChoices`); the answer forgets it again. */
  registerTile: (key: string, append: SlotAppend) => () => void;
  /** A click on a row of the place's list: at its lane where the flow shows it, else at its tile. */
  append: (key: string, entityId: string) => boolean;
  /** Let go on the tile: always at the tile, the page stays where it is. */
  appendAtTile: (key: string, entityId: string) => boolean;
};

/**
 * The ends of the places for own steps on the page by key, so the list column and the tiles reach
 * them. A click on a row of a place's list (0.17.0, Fund 21) goes to the place's lane, which brings
 * the new step into view and flashes it; while the flow is folded there is no lane, so it goes to
 * the tile as letting go there does (Fund 37: before, the click did nothing at all). A drop on the
 * tile always goes to the tile, the page stays where it is (Fund 36).
 */
export function createSlotEnds(): SlotEnds {
  const lanes = new Map<string, SlotAppend>();
  const tiles = new Map<string, SlotAppend>();

  function register(ends: Map<string, SlotAppend>, key: string, append: SlotAppend) {
    ends.set(key, append);
    return () => {
      if (ends.get(key) === append) ends.delete(key);
    };
  }

  function call(append: SlotAppend | undefined, entityId: string): boolean {
    if (!append) return false;
    append(entityId);
    return true;
  }

  return {
    registerLane: (key, append) => register(lanes, key, append),
    registerTile: (key, append) => register(tiles, key, append),
    append: (key, entityId) => call(lanes.get(key) ?? tiles.get(key), entityId),
    appendAtTile: (key, entityId) => call(tiles.get(key), entityId),
  };
}
