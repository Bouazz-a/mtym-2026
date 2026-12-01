import type { FinalWeights, Phase } from "@/types";
import { apiFetch } from "@/lib/api/client";

// The final grade's weights (admin): defence, opposition, reporter, report,
// and each problem's weight (%) in the written-report note.
// The qualifiers' weights unless the finale's are asked for
export function getFinalWeights(phase: Phase = "qualifs"): Promise<FinalWeights> {
  return apiFetch<FinalWeights>("/final-weights", { params: { phase } });
}

// The four parts, the problem weights, or both
export function updateFinalWeights(weights: Partial<FinalWeights>, phase: Phase = "qualifs"): Promise<FinalWeights> {
  return apiFetch<FinalWeights>("/final-weights", { method: "PUT", body: { ...weights, phase } });
}
