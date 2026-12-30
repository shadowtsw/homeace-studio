/** One attribute of an entity as a formula can read it; `value: null` when it has none right now. */
export type EntityAttribute = { name: string; value: string | number | boolean | null };

/** What GET /api/entities/:entityId/attributes answers. */
export type EntityAttributes = { entityId: string; attributes: EntityAttribute[] };
