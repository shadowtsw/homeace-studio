import { computed, onScopeDispose, shallowRef, watch, type ComputedRef } from "vue";

import type { FormCheck } from "@/utils/helpers/helperValueForm";
import { createPatternGate, type PatternVerdict } from "@/utils/helpers/textPatternGate";

type Unchecked = Extract<FormCheck, { state: "unchecked" }>;

function afterPattern({ value, isSecret }: Unchecked, verdict: PatternVerdict): FormCheck {
  if (verdict === "matches") return { state: "ok", value };
  if (verdict === "differs") return { state: "problem", code: "pattern" };
  if (verdict === "unchecked") return { state: "problem", code: "patternSlow" };
  // Unreadable: HA decides for an open text; a hidden one must not reach HA's log
  return isSecret ? { state: "problem", code: "patternUnreadable" } : { state: "ok", value };
}

/**
 * The form's check with the pattern's answer in it; "checking" until the answer to the text that
 * stands in the field right now is there.
 */
export function usePatternCheck(formCheck: () => FormCheck): ComputedRef<FormCheck> {
  const gate = createPatternGate();
  onScopeDispose(gate.close);

  const form = computed(formCheck);
  /** What the pattern is asked: the pattern and the text, as one string. */
  const question = computed(() =>
    form.value.state === "unchecked" ? JSON.stringify([form.value.pattern, form.value.text]) : null,
  );
  const answered = shallowRef<{ question: string; verdict: PatternVerdict } | null>(null);

  watch(
    question,
    async (asked) => {
      // Also when the same question comes back later: it is asked anew
      answered.value = null;
      if (asked === null || form.value.state !== "unchecked") return gate.cancel();

      const { pattern, text } = form.value;
      const verdict = await gate.check({ pattern, text });
      if (verdict) answered.value = { question: asked, verdict };
    },
    { immediate: true },
  );

  return computed(() => {
    if (form.value.state !== "unchecked") return form.value;
    if (answered.value?.question !== question.value) return { state: "checking" };

    return afterPattern(form.value, answered.value.verdict);
  });
}
