import { useQuery } from "@tanstack/react-query";
import { PageLoading } from "@/features/shared/primitives";
import { PresentationViewer } from "@/features/shared/ReportViewer";
import { LoadError } from "@/features/shared/widgets";
import { getOralEvaluations, saveOralEvaluation } from "@/lib/repositories/evaluationRepository";
import { oralCriteria } from "@/lib/services/gradingService";
import type { Team } from "@/types";
import { GradingCard } from "./GradingCard";
import { RoleTimer } from "./RoleTimer";
import { ROLE_MINUTES } from "./timerClock";
import { TeamHeader } from "./TeamHeader";
import type { PassageData } from "./passageContext";

// Oral tab of a passage: one grid per graded role (the observer isn't graded).
// The defender's also opens the presentation it shows, and at the finale the
// opponent's the synthesis it filled.

const GRADED_ROLES = ["defender", "opponent", "reporter"] as const;

// In practice, the presentation is a bundled sample PDF.
const SAMPLE_PRESENTATION = "/presentation-exemple.pdf";

export function OralGrading({ passage, teamById, criteria, refresh, practice = false }: PassageData) {
  const oralQ = useQuery({
    // The juror's own grades, even for an admin who also judges ("mine")
    queryKey: ["oral-evaluations", "mine", passage.id],
    queryFn: () => getOralEvaluations({ passageId: passage.id, mine: true }),
    enabled: !practice,
  });
  const finale = passage.pool.centerDay?.center === "finale";
  if (oralQ.isLoading) return <PageLoading variant="section" />;
  if (oralQ.isError) return <LoadError onRetry={() => oralQ.refetch()} />;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
      {GRADED_ROLES.map((role, i) => {
        const team = teamById.get(passage[`${role}TeamId`]);
        return (
          <GradingCard
            key={`${passage.id}:${role}`}
            header={<TeamHeader role={role} team={team} />}
            criteria={oralCriteria(criteria, role)}
            saved={(oralQ.data ?? []).find((e) => e.teamId === team?.id)}
            practice={practice}
            tourAnchors={i === 0}
            draftKey={team && `oral:${passage.id}:${team.id}`}
            onSave={async (input) => {
              if (practice) return;
              await saveOralEvaluation({ passageId: passage.id, teamId: team!.id, ...input });
              await refresh();
            }}
          >
            <RoleTimer storageKey={`timer:${passage.id}:${role}`} minutes={ROLE_MINUTES[role]} />
            {role === "defender" && <PassageFile team={team} problemNumber={passage.problemNumber} round={passage.pool.round} kind={finale ? "finale" : "qualifs"} practice={practice} />}
            {role === "opponent" && finale && <PassageFile team={team} problemNumber={passage.problemNumber} round={passage.pool.round} kind="synthesis" practice={practice} />}
          </GradingCard>
        );
      })}
    </div>
  );
}

// The file a team filed on the main site for the problem of this passage,
// when it filed one: the defender's presentation, or at the finale the
// opponent's synthesis
function PassageFile({ team, problemNumber, round, kind, practice }: {
  team: Team | undefined;
  problemNumber: number;
  round: number;
  kind: "qualifs" | "finale" | "synthesis";
  practice: boolean;
}) {
  const files = kind === "qualifs" ? team?.presentations : kind === "finale" ? team?.finalePresentations : team?.finaleSyntheses;
  // At the finale the main site files them by day (1 or 2) where a problem would be
  const file = files?.find((p) => p.problemNumber === (kind === "qualifs" ? problemNumber : round));
  const what = kind === "synthesis" ? "synthèse" : "présentation";
  if (!team || !file) {
    return (
      <p className="font-open text-sm italic" style={{ color: "var(--ink-faint)" }}>
        Aucune {what} déposée pour ce problème.
      </p>
    );
  }
  return (
    <div data-tour={kind === "synthesis" ? undefined : "presentation"} className="w-fit">
      <PresentationViewer
        presentationId={file.id}
        kind={kind}
        src={practice ? SAMPLE_PRESENTATION : undefined}
        title={`${team.quadrigram}, ${what} du problème ${problemNumber}`}
      />
    </div>
  );
}
