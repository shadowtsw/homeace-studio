/**
 * A list as HA has it, and whether HA said while answering that it is still starting. Until then
 * something may be missing from it, so nobody may take that for deleted (docs/api.md, "While Home
 * Assistant starts"). The envelope sends the items as `data` and the sign beside it.
 */
export class HaList<T> {
  readonly items: T[];
  readonly isHaStarting: boolean;

  constructor({ items, isHaStarting }: { items: T[]; isHaStarting: boolean }) {
    this.items = items;
    this.isHaStarting = isHaStarting;
  }

  /** The same answer of HA with other items (more fields, another order). */
  with<U>(items: U[]): HaList<U> {
    return new HaList({ items, isHaStarting: this.isHaStarting });
  }
}
