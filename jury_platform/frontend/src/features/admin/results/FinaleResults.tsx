import { useMemo } from "react";
import { Alert, Badge, BrutalCard, PageHeader, PageLoading, PageMotion } from "@/features/shared/primitives";
import { GridIcon } from "@/features/shared/icons";
import { EmptyState, LoadError } from "@/features/shared/widgets";
import { queryState } from "@/features/shared/queryState";
import { frNote } from "@/lib/services/gradingService";
import { FINAL_PART_LABELS, FINAL_PARTS, finaleTeamResults } from "@/lib/services/results";
import { standings, type Standing } from "@/lib/services/standings";
import { ExportButton } from "../ExportButton";
import { useExport } from "../useExport";
import { useGradedPassages } from "../useGradedPassages";

// Résultats of the finale: the finalists ranked on their final grade. Each
// part is the mean of the team's two passages in that role (its two
// reports for the written part), graded so far, then the qualifiers'
// formula with the finale's coefficients (Critères). A grade stays empty
// until every weighted part has a note.

const pct = (v: number | null) => (v === null ? "-" : `${frNote(Math.round(v * 10) / 10)} %`);

export function FinaleResults() {
  const { queries, teams, weights, results } = useGradedPassages("finale");
  const rows = useMemo(() => standings(finaleTeamResults(results, weights), weights), [results, weights]);
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const ranked = [...rows].sort((a, b) => (a.ranks.final ?? Infinity) - (b.ranks.final ?? Infinity)
    || (teamById.get(a.teamId)?.quadrigram ?? "").localeCompare(teamById.get(b.teamId)?.quadrigram ?? ""));
  const exporter = useExport(async () => (await import("@/lib/services/finaleExport")).exportFinaleRanking(
    ranked.map((standing) => ({ standing, quadrigram: teamById.get(standing.teamId)?.quadrigram ?? "?", name: teamById.get(standing.teamId)?.name ?? "" })),
  ));

  const load = queryState(...queries);
  if (load.loading) return <PageLoading />;
  if (load.failed) return <LoadError onRetry={load.retry} />;

  const done = results.reduce((s, r) => s + r.done, 0);
  const expected = results.reduce((s, r) => s + r.expected, 0);
  const pending = rows.filter((r) => r.notes.final === null).length;

  return (
    <PageMotion className="space-y-8">
      <PageHeader
        eyebrow="Finale"
        title="Résultats"
        sub={`Chaque note est la moyenne des deux tours (des passages notés jusqu'ici), puis la formule des qualifications avec les coefficients de la finale. ${done}/${expected} évaluations saisies.`}
        right={rows.length ? <ExportButton {...exporter} /> : undefined}
      />
      {exporter.error && <Alert>{exporter.error}</Alert>}
      {rows.length === 0 ? (
        <EmptyState icon={GridIcon} title="Pas encore de résultats" sub="Ils apparaîtront ici une fois les deux tours tirés et notés." />
      ) : (
        <>
          {pending > 0 && (
            <Alert tone="warning" title="Classement provisoire">
              {pending} finaliste{pending > 1 ? "s n'ont" : " n'a"} pas encore de note dans chaque partie : {pending > 1 ? "elles restent" : "elle reste"} sans note finale.
            </Alert>
          )}
          <BrutalCard className="overflow-hidden">
            <div className="table-scroll">
              <table className="brutal-table">
                <thead>
                  <tr>
                    <th>Rang</th>
                    <th>Équipe</th>
                    {FINAL_PARTS.map((part) => <th key={part}>{FINAL_PART_LABELS[part]} ({weights[part]})</th>)}
                    <th style={{ borderRight: "none" }}>Note finale</th>
                  </tr>
                </thead>
                <tbody>
                  {ranked.map((s) => <Row key={s.teamId} standing={s} quad={teamById.get(s.teamId)?.quadrigram} name={teamById.get(s.teamId)?.name} />)}
                </tbody>
              </table>
            </div>
          </BrutalCard>
        </>
      )}
    </PageMotion>
  );
}

function Row({ standing: s, quad, name }: { standing: Standing; quad?: string; name?: string }) {
  return (
    <tr>
      <td className="font-mont text-sm tabular-nums" style={{ fontWeight: 900, color: "var(--forest)" }}>{s.ranks.final ?? "-"}</td>
      <td>
        <div className="font-mont text-xs" style={{ color: "var(--forest)", fontWeight: 900, letterSpacing: "0.05em" }}>{quad ?? "?"}</div>
        <div className="font-open text-xs truncate" style={{ color: "var(--ink-soft)", maxWidth: "14rem" }}>{name}</div>
      </td>
      {FINAL_PARTS.map((part) => <td key={part} className="font-open text-sm tabular-nums">{pct(s.notes[part])}</td>)}
      <td style={{ borderRight: "none" }}>
        {s.notes.final === null ? <Badge tone="saffron">En attente</Badge> : (
          <span className="font-mont text-sm tabular-nums" style={{ color: "var(--saffron-dark)", fontWeight: 900 }}>{pct(s.notes.final)}</span>
        )}
      </td>
    </tr>
  );
}
