/** What HA answers when a template is rendered once ("Ergebnis jetzt"). */
export type RenderAnswer =
  | {
      /** HA's result: a number, true/false, a text, a list …; cut to 2,000 characters. */
      result: unknown;
      /** The result was longer and is cut; a list or object is then its JSON text. */
      isCut: boolean;
      /** The entities HA watches for this template ("Beobachtet"). */
      entities: string[];
      /** HA watches every state (`states | …`), so `entities` is not the whole story. */
      watchesAll: boolean;
      /** A warning HA sent instead of the result (e.g. an unknown filter argument). */
      warning?: string;
    }
  | {
      /** HA's own words: a typo in the template, an unknown entity in strict mode, the time limit. */
      error: string;
    };

/** HA's template engine, read only: renders a template once and forgets it. */
export interface TemplatesRepository {
  render(template: string): Promise<RenderAnswer>;
}
