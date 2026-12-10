import { apiPost } from "./api";

/** Mirrors `backend/src/templates/templates.service.ts` (`RenderReply`). */
export type RenderReply =
  | {
      /** HA's result: a number, true/false, a text, a list …; cut to 2,000 characters. */
      result: unknown;
      /** The result was longer and is cut; a list or object is then its JSON text. Not shown: the page
       * shows 300 characters anyway. */
      isCut?: boolean;
      /** The entities HA watches for this formula ("Beobachtet"), at most 50. */
      entities: string[];
      /** HA watches every state, so `entities` is not the whole story. */
      watchesAll: boolean;
      /** A warning HA sent instead of the result. */
      warning?: string;
    }
  /** HA's own words, plain text (never markup). */
  | { error: string }
  /** A newer formula of the same person came in meanwhile; this one never reached HA. */
  | { superseded: true };

/**
 * "Ergebnis jetzt" (0.17 #7, docs/api.md): HA computes the formula once, read only, with its own time
 * limit. Only the window that is being edited asks, after a pause in typing.
 */
export function renderTemplate(template: string): Promise<RenderReply> {
  return apiPost<RenderReply>({ path: "/templates/render", body: { template } });
}
