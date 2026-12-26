import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Badge, BrutalCard, PageHeader, PageLoading, PageMotion } from "@/features/shared/primitives";
import { GridIcon } from "@/features/shared/icons";
import { EmptyState, LoadError } from "@/features/shared/widgets";
import { queryState } from "@/features/shared/queryState";
import { frNote } from "@/lib/services/gradingService";
import { FINAL_PART_LABELS, FINAL_PARTS, finaleTeamResults } from "@/lib/services/results";
import { getAccounts } from "@/lib/repositories/accountRepository";
import { standings, teamJurorGaps, type Standing, type TeamPerformance } from "@/lib/services/standings";
import type { FinalPart } from "@/lib/services/results";
import { ExportButton } from "../ExportButton";
import { useExport } from "../useExport";
import { useGradedPassages } from "../useGradedPassages";

// Résultats of the finale: the finalists ranked on their final grade. Each
// part is the mean of the team's two passages in that role (its two
// reports for the written part), graded so far, then the qualifiers'
// formula with the finale's coefficients (Critères). A grade stays empty
// until every weighted part has a note. Under each note, round by round, the
// bar from the lowest juror note to the highest: its length and color say
// whether the duo agreed, to see a juror much harsher or kinder than the other.

const pct = (v: number | null) => (v === null ? "-" : `${frNote(Math.round(v * 10) / 10)} %`);

export function FinaleResults() {
  const { queries, teams, weights, results } = useGradedPassages("finale");
  const rows = useMemo(() => standings(finaleTeamResults(results, weights), weights), [results, weights]);
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const gaps = useMemo(() => teamJurorGaps(results), [results]);
  const accountsQ = useQuery({ queryKey: ["accounts"], queryFn: () => getAccounts() });
  const jurorName = useMemo(() => {
    const names = new Map((accountsQ.data ?? []).map((a) => [a.id, `${a.firstName} ${a.lastName}`]));
    return (id: string) => names.get(id) ?? "un juré";
  }, [accountsQ.data]);
  const ranked = [...rows].sort((a, b) => (a.ranks.final ?? Infinity) - (b.ranks.final ?? Infinity)
    || (teamById.get(a.teamId)?.quadrigram ?? "").localeCompare(teamById.get(b.teamId)?.quadrigram ?? ""));
  const exporter = useExport(async () => (await import("@/lib/services/finaleExport")).exportFinaleXlsx());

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
          <GapLegend />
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
                  {ranked.map((s) => <Row key={s.teamId} standing={s} quad={teamById.get(s.teamId)?.quadrigram} name={teamById.get(s.teamId)?.name} performances={gaps.get(s.teamId)} jurorName={jurorName} />)}
                </tbody>
              </table>
            </div>
          </BrutalCard>
        </>
      )}
    </PageMotion>
  );
}

function Row({ standing: s, quad, name, performances, jurorName }: {
  standing: Standing;
  quad?: string;
  name?: string;
  performances?: Record<FinalPart, TeamPerformance[]>;
  jurorName: (id: string) => string;
}) {
  return (
    <tr>
      <td className="font-mont text-sm tabular-nums" style={{ fontWeight: 900, color: "var(--forest)" }}>{s.ranks.final ?? "-"}</td>
      <td>
        <div className="font-mont text-xs" style={{ color: "var(--forest)", fontWeight: 900, letterSpacing: "0.05em" }}>{quad ?? "?"}</div>
        <div className="font-open text-xs truncate" style={{ color: "var(--ink-soft)", maxWidth: "14rem" }}>{name}</div>
      </td>
      {FINAL_PARTS.map((part) => (
        <td key={part} className="font-open text-sm tabular-nums">
          {pct(s.notes[part])}
          {performances?.[part].map((p) => <JurorGap key={p.passage} performance={p} jurorName={jurorName} />)}
        </td>
      ))}
      <td style={{ borderRight: "none" }}>
        {s.notes.final === null ? <Badge tone="saffron">En attente</Badge> : (
          <span className="font-mont text-sm tabular-nums" style={{ color: "var(--saffron-dark)", fontWeight: 900 }}>{pct(s.notes.final)}</span>
        )}
      </td>
    </tr>
  );
}

// How far apart a duo's notes are, in points out of 100
const LEVELS = [
  { upTo: 10, color: "var(--sage-dark)", label: "Jurés d'accord", range: "jusqu'à 10 points d'écart" },
  { upTo: 20, color: "var(--saffron-dark)", label: "Écart notable", range: "de 10 à 20 points" },
  { upTo: Infinity, color: "var(--clay)", label: "Fort désaccord", range: "plus de 20 points" },
];
const level = (gap: number) => LEVELS.find((l) => gap <= l.upTo + 1e-9)!;
const fr = (n: number) => frNote(Math.round(n * 10) / 10);

function GapLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 font-open text-sm" style={{ color: "var(--ink-soft)" }}>
      <span>Sous chaque note, tour par tour, la barre va de la note du juré le plus sévère à celle du plus généreux (sur 100) :</span>
      {LEVELS.map((l) => (
        <span key={l.label} className="inline-flex items-center gap-2">
          <span className="inline-block" style={{ width: 22, height: 5, background: l.color }} />
          <span><strong className="font-mont text-xs" style={{ color: l.color }}>{l.label}</strong> {l.range}</span>
        </span>
      ))}
      <span style={{ color: "var(--ink-faint)" }}>Survolez une barre pour voir les jurés.</span>
    </div>
  );
}

// One performance: its jurors' notes on a 0 to 100 line, the bar between the
// lowest and the highest in the color of the gap, and the gap itself
function JurorGap({ performance: { round, passage, notes, gap }, jurorName }: { performance: TeamPerformance; jurorName: (id: string) => string }) {
  const percents = notes.map((n) => n.percent);
  const [low, high] = [Math.min(...percents), Math.max(...percents)];
  const color = gap === null ? "var(--ink-faint)" : level(gap).color;
  const text = `Tour ${round}, ${passage} : ${notes.map((n) => `${jurorName(n.juryId)} ${fr(n.percent)}`).join(", ")}${gap === null ? "" : `, écart ${fr(gap)} points`}`;
  const at = (v: number) => `${Math.min(100, Math.max(0, v))}%`;
  return (
    <div className="mt-1 flex items-center gap-2" title={text}>
      <span className="font-mont text-micro shrink-0" style={{ color: "var(--ink-faint)", fontWeight: 800, width: "1.3rem" }}>T{round}</span>
      <span role="img" aria-label={text} className="relative block shrink-0" style={{ width: "6.5rem", height: 12 }}>
        <span className="absolute inset-x-0" style={{ top: 5, height: 2, background: "var(--border)" }} />
        <span className="absolute" style={{ left: at(low), width: `${Math.max(0, high - low)}%`, top: 4, height: 4, background: color }} />
        {notes.map((n, i) => (
          <span key={i} className="absolute rounded-full" style={{ left: at(n.percent), top: 1, width: 10, height: 10, marginLeft: -5, background: "var(--surface)", border: `2px solid ${color}` }} />
        ))}
      </span>
      <span className="font-mont text-xs tabular-nums whitespace-nowrap" style={{ color, fontWeight: 800 }}>
        {gap === null ? "1 juré" : `${fr(gap)} pts`}
      </span>
    </div>
  );
}
