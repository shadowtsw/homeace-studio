import { onScopeDispose, ref, watch, type Ref } from "vue";

import { RENDER_DELAY_MS } from "@/constants/templates";
import { TEMPLATE_MAX_LENGTH } from "@/core/sensors/templateCheck";
import { renderTemplate, type RenderReply } from "@/services/templatesService";

/** What "Ergebnis jetzt" shows. */
export type FormulaResult =
  | { state: "empty" }
  | { state: "tooLong" }
  | { state: "computing" }
  | { state: "done"; result: unknown; entities: string[]; watchesAll: boolean; warning?: string }
  | { state: "error"; message: string }
  /** No answer (network, HA away): saving is not held up by it. */
  | { state: "notNow" };

/**
 * The answer as shown. The backend always sends `entities` and `watchesAll` (HA 2025.8 to 2026.12
 * always send `listeners`); an answer without them still shows, as "nothing watched".
 */
function doneOf(reply: Extract<RenderReply, { result: unknown }>): FormulaResult {
  const done: FormulaResult = {
    state: "done",
    result: reply.result,
    entities: Array.isArray(reply.entities) ? reply.entities : [],
    watchesAll: reply.watchesAll === true,
  };
  if (reply.warning === undefined || reply.warning === "") return done;

  return { ...done, warning: reply.warning };
}

/**
 * "Ergebnis jetzt" of the formula being typed (0.17 #7): HA computes it once, read only, after a
 * pause in typing; only the newest answer counts. Only the open window asks, never the flow in the
 * background. The backend holds at most one request per person in HA.
 */
export function useFormulaResult(text: Ref<string>) {
  const result = ref<FormulaResult>({ state: "empty" });
  /** Tells late answers apart: only the newest counts. */
  let asked = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function stop(): void {
    if (timer) clearTimeout(timer);
    timer = null;
  }

  async function compute(formula: string): Promise<void> {
    const mine = ++asked;
    try {
      const reply = await renderTemplate(formula);
      if (mine !== asked || "superseded" in reply) return;

      result.value = "error" in reply ? { state: "error", message: reply.error } : doneOf(reply);
    } catch {
      if (mine === asked) result.value = { state: "notNow" };
    }
  }

  watch(
    text,
    (formula) => {
      stop();
      // A later answer to an older text must not overwrite what is shown now
      asked += 1;

      if (formula.trim() === "") {
        result.value = { state: "empty" };
        return;
      }
      if (formula.length > TEMPLATE_MAX_LENGTH) {
        result.value = { state: "tooLong" };
        return;
      }
      result.value = { state: "computing" };
      timer = setTimeout(() => void compute(formula), RENDER_DELAY_MS);
    },
    { immediate: true },
  );

  onScopeDispose(() => {
    stop();
    asked += 1;
  });

  return { result };
}
