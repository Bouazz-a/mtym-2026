import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageLoading } from "@/features/shared/primitives";
import { ReportPanel, ReportViewer } from "@/features/shared/ReportViewer";
import { useMediaQuery } from "@/features/shared/useMediaQuery";
import { LoadError } from "@/features/shared/widgets";
import { getFinaleReportEvaluations, getReportEvaluations, saveFinaleReportEvaluation, saveReportEvaluation } from "@/lib/repositories/evaluationRepository";
import { reportCriteria } from "@/lib/services/gradingService";
import type { Criterion, ReportEvaluation, Team } from "@/types";
import { GradingCard } from "./GradingCard";
import { TeamHeader } from "./TeamHeader";
import type { PassageData } from "./passageContext";

// Written-report tab of a passage: the defender's report for the problem it
// defends. At the finale, its part B report, on the finale grid, graded
// apart from the qualifiers'.

// In practice, the report is a bundled sample PDF.
const SAMPLE_REPORT = "/rapport-exemple.pdf";

// Below this, two columns would leave neither the grid nor the PDF readable
const SIDE_BY_SIDE = "(min-width: 1280px)";

export function ReportGrading({ passage, teamById, criteria, refresh, practice = false }: PassageData) {
  const finale = passage.pool.centerDay?.center === "finale";
  const reportQ = useQuery({
    // The juror's own grades, even for an admin who also judges ("mine")
    queryKey: [finale ? "finale-report-evaluations" : "report-evaluations", "mine", passage.defenderTeamId],
    queryFn: () => (finale ? getFinaleReportEvaluations : getReportEvaluations)({ teamId: passage.defenderTeamId, mine: true }),
    enabled: !practice,
  });
  if (reportQ.isLoading) return <PageLoading variant="section" />;
  if (reportQ.isError) return <LoadError onRetry={() => reportQ.refetch()} />;

  const defender = teamById.get(passage.defenderTeamId);
  return (
    <ReportWorkspace
      team={defender}
      problemNumber={passage.problemNumber}
      criteria={criteria}
      header={<TeamHeader role="defender" team={defender} />}
      saved={(reportQ.data ?? []).find((e) => e.problemNumber === passage.problemNumber)}
      finale={finale}
      practice={practice}
      onSaved={refresh}
    />
  );
}

// A report and its grading grid. Wide enough, the PDF sits next to the
// grid and follows the page as it scrolls, so reading and grading happen
// side by side; otherwise a button opens it in a modal. Shared by the
// passage's Rapport écrit tab and "Mes rapports".
export function ReportWorkspace({
  team,
  problemNumber,
  criteria,
  header,
  saved,
  finale = false,
  practice = false,
  onSaved,
}: {
  team: Team | undefined;
  problemNumber: number;
  criteria: Criterion[];
  header: ReactNode;
  saved: ReportEvaluation | undefined; // the juror's own evaluation, if any
  finale?: boolean; // a finale report (part B), saved apart
  practice?: boolean; // the guide's practice passage: a sample PDF, nothing sent
  onSaved: () => Promise<unknown>; // refetch evaluations after a save
}) {
  const sideBySide = useMediaQuery(SIDE_BY_SIDE);
  const report = (finale ? team?.finaleReports : team?.reports)?.find((r) => r.problemNumber === problemNumber);
  const title = `${team ? `${team.quadrigram}, rapport` : "Rapport"} du problème ${problemNumber}`;
  const beside = sideBySide && report;

  return (
    <div className={beside ? "grid gap-6 items-start" : "max-w-3xl"}
      style={beside ? { gridTemplateColumns: "minmax(0, 34rem) minmax(0, 1fr)" } : undefined}
    >
      <GradingCard
        key={`${team?.id}:${problemNumber}`} // a fresh grid (and draft) per report
        header={header}
        criteria={reportCriteria(criteria, problemNumber)}
        saved={saved}
        outOf={20}
        disabled={!report}
        disabledHint="Aucun rapport déposé pour ce problème : rien à noter pour l'instant."
        practice={practice}
        draftKey={team && `${finale ? "finale-report" : "report"}:${team.id}:${problemNumber}`}
        onSave={async (input) => {
          if (practice || !team) return;
          await (finale ? saveFinaleReportEvaluation : saveReportEvaluation)({ teamId: team.id, problemNumber, ...input });
          await onSaved();
        }}
      >
        {report && !beside && (
          <div data-tour="report-viewer" className="inline-block">
            <ReportViewer reportId={report.id} finale={finale} src={practice ? SAMPLE_REPORT : undefined} title={title} />
          </div>
        )}
      </GradingCard>

      {beside && (
        // Sticky under the top bar: the report stays in view while the grid
        // is scrolled through.
        <div data-tour="report-viewer" className="sticky" style={{ top: "5rem" }}>
          <ReportPanel reportId={report.id} finale={finale} src={practice ? SAMPLE_REPORT : undefined} title={title} />
        </div>
      )}
    </div>
  );
}
