import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { getAdmissibles } from "@/lib/repositories/admissiblesRepository";
import { getCriteria } from "@/lib/repositories/criteriaRepository";
import { getFinaleReportEvaluations, getOralEvaluations, getReportEvaluations } from "@/lib/repositories/evaluationRepository";
import { getFinalWeights } from "@/lib/repositories/finalWeightsRepository";
import { getPools } from "@/lib/repositories/poolRepository";
import { getTeams } from "@/lib/repositories/teamRepository";
import { defendedProblems, outsideList } from "@/lib/services/admissibility";
import { DEFAULT_WEIGHTS, passageResults, writtenReportNotes } from "@/lib/services/results";
import type { Phase } from "@/types";
import { inPhase } from "@/lib/services/phase";

// What the Notes and Résultats pages share: the pools, the teams, every
// evaluation and the final grade's weights, turned into per-passage results
// and each team's written-report note (all its reports together, those of a
// team left out of the admissibles counted 0 once the list is fixed). The
// queries come along so a page can add its own to its loading state, and the
// evaluations themselves for the pages that go down to one juror's note.
// At the finale: its pools, grids, report grades and coefficients (no
// admissibles there, and `written` stays the qualifiers' notion).
const NONE: never[] = []; // the same empty list at every render, while a query loads

export function useGradedPassages(phase: Phase = "qualifs") {
  const finale = phase === "finale";
  const poolsQ = useQuery({ queryKey: ["pools"], queryFn: () => getPools() });
  const teamsQ = useQuery({ queryKey: ["teams"], queryFn: () => getTeams() });
  const criteriaQ = useQuery({ queryKey: finale ? ["criteria", "finale"] : ["criteria"], queryFn: () => getCriteria(phase) });
  const oralQ = useQuery({ queryKey: ["oral-evaluations"], queryFn: () => getOralEvaluations() });
  const reportQ = useQuery({
    queryKey: [finale ? "finale-report-evaluations" : "report-evaluations"],
    queryFn: () => (finale ? getFinaleReportEvaluations() : getReportEvaluations()),
  });
  const weightsQ = useQuery({ queryKey: finale ? ["final-weights", "finale"] : ["final-weights"], queryFn: () => getFinalWeights(phase) });
  const admissiblesQ = useQuery({ queryKey: ["admissibles"], queryFn: getAdmissibles, enabled: !finale });

  const pools = useMemo(() => inPhase(poolsQ.data ?? NONE, phase), [poolsQ.data, phase]);
  const teams = teamsQ.data ?? NONE;
  const weights = weightsQ.data ?? DEFAULT_WEIGHTS;
  const criteria = criteriaQ.data ?? NONE;
  const oral = oralQ.data ?? NONE;
  const report = reportQ.data ?? NONE;
  const admissibles = admissiblesQ.data ?? null;
  // Worked out again only when the data changes: these pages render at each
  // pick of a view or of a row, and going through every evaluation each time
  // made them answer late
  const results = useMemo(() => passageResults(pools, criteria, oral, report), [pools, criteria, oral, report]);
  const written = useMemo(
    () => writtenReportNotes(
      teams, criteria, report, weights.problemWeights, outsideList(admissibles, pools),
      weights.reportDefendedOnly ? defendedProblems(pools) : undefined,
    ),
    [teams, criteria, report, weights.problemWeights, weights.reportDefendedOnly, admissibles, pools],
  );
  return {
    queries: finale ? [poolsQ, teamsQ, criteriaQ, oralQ, reportQ, weightsQ] : [poolsQ, teamsQ, criteriaQ, oralQ, reportQ, weightsQ, admissiblesQ],
    admissibles,
    pools,
    teams,
    weights,
    criteria,
    oral,
    report,
    results,
    written,
  };
}
