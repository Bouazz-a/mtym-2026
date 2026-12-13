import { useQuery } from "@tanstack/react-query";
import { BrutalCard, PageHeader, PageLoading, PageMotion } from "@/features/shared/primitives";
import { PresentationViewer, ReportViewer } from "@/features/shared/ReportViewer";
import { DocumentIcon } from "@/features/shared/icons";
import { EmptyState, LoadError } from "@/features/shared/widgets";
import { getFinaleFiles } from "@/lib/repositories/finaleRepository";
import type { FinaleFiles as TeamFiles } from "@/types";
import { QUALIFS_PROBLEMS } from "@/utils/labels";

// The finale's « Affectation des rapports », until its reports are handed
// out: what the national import brought (backend/scripts/import-teams.ts),
// team by team, each file opened as it is. Grading them comes with the
// finale's grading.

const count = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
const none = <span className="font-open text-xs" style={{ color: "var(--ink-faint)" }}>-</span>;

export function FinaleFiles() {
  const filesQ = useQuery({ queryKey: ["finale-files"], queryFn: getFinaleFiles });
  if (filesQ.isLoading) return <PageLoading />;
  if (filesQ.isError) return <LoadError onRetry={() => filesQ.refetch()} />;
  const teams = filesQ.data ?? [];
  const total = (key: "finaleReports" | "finalePresentations" | "finaleSyntheses") => teams.reduce((n, t) => n + t[key].length, 0);

  return (
    <PageMotion className="space-y-8">
      <PageHeader
        eyebrow="Gestion du tournoi"
        title="Rapports de la finale"
        sub={`Importés du site principal (équipes au statut FINALIST) : ${count(total("finaleReports"), "rapport", "rapports")}, ${count(total("finalePresentations"), "présentation", "présentations")}, ${count(total("finaleSyntheses"), "synthèse", "synthèses")}. Relancer l'import après chaque date limite de dépôt.`}
      />
      {teams.length === 0 ? (
        <EmptyState
          icon={DocumentIcon}
          title="Aucun fichier de la finale importé"
          sub="Ils apparaissent ici après l'import du site principal (scripts/import-from-mainsite.sh)."
        />
      ) : (
        <BrutalCard className="overflow-hidden">
          <div className="table-scroll">
            <table className="brutal-table">
              <thead>
                <tr>
                  <th>Équipe</th>
                  {QUALIFS_PROBLEMS.map((p) => <th key={p}>Rapport P{p}</th>)}
                  <th>Présentations</th>
                  <th style={{ borderRight: "none" }}>Synthèses</th>
                </tr>
              </thead>
              <tbody>
                {teams.map((team) => <Row key={team.id} team={team} />)}
              </tbody>
            </table>
          </div>
        </BrutalCard>
      )}
    </PageMotion>
  );
}

function Row({ team }: { team: TeamFiles }) {
  const quad = team.quadrigram;
  return (
    <tr>
      <td>
        <div className="font-mont text-xs" style={{ color: "var(--forest)", fontWeight: 900, letterSpacing: "0.05em" }}>{quad}</div>
        <div className="font-open text-xs truncate" style={{ color: "var(--ink-soft)", maxWidth: "14rem" }}>{team.name}</div>
      </td>
      {QUALIFS_PROBLEMS.map((p) => {
        const report = team.finaleReports.find((r) => r.problemNumber === p);
        return (
          <td key={p}>
            {report ? <ReportViewer reportId={report.id} finale title={`${quad}, rapport du problème ${p} (finale)`} label="Voir" /> : none}
          </td>
        );
      })}
      <td>
        <Files files={team.finalePresentations} render={(f) => (
          <PresentationViewer key={f.id} presentationId={f.id} kind="finale" title={`${quad}, présentation du problème ${f.problemNumber}`} label={`P${f.problemNumber}`} />
        )} />
      </td>
      <td style={{ borderRight: "none" }}>
        <Files files={team.finaleSyntheses} render={(f) => (
          <PresentationViewer key={f.id} presentationId={f.id} kind="synthesis" title={`${quad}, synthèse du problème ${f.problemNumber}`} label={`P${f.problemNumber}`} />
        )} />
      </td>
    </tr>
  );
}

function Files({ files, render }: { files: { id: string; problemNumber: number }[]; render: (file: { id: string; problemNumber: number }) => React.ReactNode }) {
  return files.length ? <div className="flex flex-wrap gap-1.5">{files.map(render)}</div> : none;
}
