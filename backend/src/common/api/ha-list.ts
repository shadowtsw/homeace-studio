import type { EntityRename } from "../../ha/recent-renames";

type HaListOptions<T> = { items: T[]; isHaStarting: boolean; renamed?: EntityRename[] };

/**
 * A list as HA has it, and whether HA said while answering that it is still starting. Until then
 * something may be missing from it, so nobody may take that for deleted (docs/api.md, "While Home
 * Assistant starts"). `renamed`: what is missing because it has another entity ID now
 * (`RecentRenames`). The envelope sends the items as `data` and the rest beside it.
 */
export class HaList<T> {
  readonly items: T[];
  readonly isHaStarting: boolean;
  readonly renamed: EntityRename[];

  constructor({ items, isHaStarting, renamed = [] }: HaListOptions<T>) {
    this.items = items;
    this.isHaStarting = isHaStarting;
    this.renamed = renamed;
  }

  /** The same answer of HA with other items (more fields, another order). */
  with<U>(items: U[]): HaList<U> {
    return new HaList({ items, isHaStarting: this.isHaStarting, renamed: this.renamed });
  }
}
