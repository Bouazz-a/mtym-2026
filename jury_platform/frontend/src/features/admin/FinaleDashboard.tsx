import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BrutalCard, Btn, PageHeader, PageLoading, PageMotion, SectionHeading, Stagger } from "@/features/shared/primitives";
import { DetailPart, DetailRow, ExpandChevron } from "@/features/shared/DetailRow";
import { LoadError, ROLE_PALETTE, StatCard } from "@/features/shared/widgets";
import { queryState } from "@/features/shared/queryState";
import { useFinalists } from "@/features/shared/PhaseContext";
import { getAccounts } from "@/lib/repositories/accountRepository";
import { getCenterDays } from "@/lib/repositories/centerDayRepository";
import { getPools } from "@/lib/repositories/poolRepository";
import { finalistFigures, finalistRows, type FinalistRow } from "@/lib/services/finaleDashboard";
import { frNote } from "@/lib/services/gradingService";
import { inPhase } from "@/lib/services/phase";
import { GRADED_ROLES, percent, teamResults, type PassageResult } from "@/lib/services/results";
import { standings } from "@/lib/services/standings";
import type { Team } from "@/types";
import { centerLabel } from "@/utils/labels";
import { useGradedPassages } from "./useGradedPassages";

// The admins' home once the finale has started: where its preparation
// stands, then the 36 finalists with their qualifier results (rank among
// every qualifier team, final grade and its four parts); a row unrolls the
// team's qualifier passages, each juror's note.

const COLUMNS = ["Rang", "Équipe", "Centre", "Note finale", "Déf.", "Opp.", "Rap.", "Écrit"];
const pct = (p: number | null) => (p === null ? "" : `${frNote(Math.round(p * 10) / 10)} %`);

export function FinaleDashboard() {
  const { finalists } = useFinalists();
  const graded = useGradedPassages();
  const daysQ = useQuery({ queryKey: ["center-days"], queryFn: () => getCenterDays() });
  const poolsQ = useQuery({ queryKey: ["pools"], queryFn: () => getPools() });
  const accountsQ = useQuery({ queryKey: ["accounts"], queryFn: () => getAccounts() });
  const [open, setOpen] = useState<Set<string>>(new Set());

  const all = [...graded.queries, daysQ, poolsQ, accountsQ];
  if (all.some((q) => q.isLoading)) return <PageLoading />;
  const load = queryState(...all);
  if (load.failed) return <LoadError onRetry={load.retry} />;

  const teamById = new Map(graded.teams.map((t) => [t.id, t]));
  const names = new Map((accountsQ.data ?? []).map((a) => [a.id, `${a.firstName} ${a.lastName}`]));
  const list = standings(teamResults(graded.results, graded.weights, graded.written), graded.weights);
  const rows = finalistRows(list, finalists?.teamIds ?? []);
  const figures = finalistFigures(rows, (id) => teamById.get(id)?.center);

  const finaleDays = (daysQ.data ?? []).filter((d) => d.center === "finale");
  const finalePassages = inPhase(poolsQ.data ?? [], "finale").flatMap((p) => p.passages);
  const withDuo = finalePassages.filter((p) => p.duo).length;
  const toggle = (id: string) => setOpen((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  return (
    <PageMotion className="space-y-10">
      <PageHeader
        eyebrow="Tableau de bord"
        title="Finale"
        sub="Où en est la préparation de la finale, et les finalistes avec leurs résultats des qualifications."
        right={
          <div className="flex gap-2">
            <Link to="/tournoi"><Btn>Tirage des deux tours</Btn></Link>
            <Link to="/jury"><Btn variant="ghost">Jury et duos</Btn></Link>
          </div>
        }
      />

      <Stagger className="grid grid-cols-2 lg:grid-cols-4 gap-6">
        <StatCard label="Finalistes" value={figures.count} />
        <StatCard label="Journées" value={finaleDays.length} denom={2} progressColor="var(--sage)" highlight={finaleDays.length === 2} />
        <StatCard label="Passages tirés" value={finalePassages.length} progressColor="var(--forest-soft)" />
        <StatCard label="Passages avec un duo" value={withDuo} denom={finalePassages.length || undefined} progressColor="var(--sage)" highlight={finalePassages.length > 0 && withDuo === finalePassages.length} />
      </Stagger>

      <section>
        <SectionHeading title="Finalistes" />
        <p className="font-open text-sm mb-4" style={{ color: "var(--ink-soft)", maxWidth: "62rem" }}>
          {figures.byCenter.map(([center, n]) => `${centerLabel(center)} (${n})`).join(", ")}.
          {figures.cutGrade !== null && <> Dernière note finale retenue : <strong className="font-mont">{pct(figures.cutGrade)}</strong>.</>}{" "}
          Le rang est celui parmi toutes les équipes des qualifications. Cliquez sur une équipe pour voir ses passages.
        </p>
        <BrutalCard className="overflow-hidden">
          <div className="table-scroll">
            <table className="brutal-table brutal-table--manual-stripes">
              <thead>
                <tr>
                  {COLUMNS.map((c, i) => (
                    <th key={c} className={i > 2 ? "text-right" : undefined} style={i === COLUMNS.length - 1 ? { borderRight: "none" } : undefined}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <FinalistLine
                    key={row.teamId}
                    row={row}
                    team={teamById.get(row.teamId)}
                    alt={i % 2 === 1}
                    open={open.has(row.teamId)}
                    onToggle={() => toggle(row.teamId)}
                    passages={graded.results.filter((r) => GRADED_ROLES.some((role) => r.oral[role].teamId === row.teamId))}
                    names={names}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </BrutalCard>
      </section>
    </PageMotion>
  );
}

function FinalistLine({
  row, team, alt, open, onToggle, passages, names,
}: {
  row: FinalistRow;
  team: Team | undefined;
  alt: boolean;
  open: boolean;
  onToggle: () => void;
  passages: PassageResult[];
  names: Map<string, string>;
}) {
  const notes = row.standing?.notes;
  return (
    <>
      <tr
        className={`row-clickable${alt ? " row-alt" : ""}`}
        tabIndex={0}
        aria-expanded={open}
        onClick={onToggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onToggle();
          }
        }}
      >
        <td className="font-mont tabular-nums" style={{ fontWeight: 900, color: "var(--forest)" }}>
          <span className="inline-flex items-center gap-2"><ExpandChevron open={open} />{row.rank ?? ""}</span>
        </td>
        <td>
          <div className="font-mont text-xs" style={{ color: "var(--forest)", fontWeight: 900 }}>{team?.quadrigram ?? "?"}</div>
          <div className="font-open text-micro" style={{ color: "var(--ink-faint)" }}>{team?.name}</div>
        </td>
        <td className="font-open text-xs">{team ? centerLabel(team.center) : ""}</td>
        <td className="font-mont tabular-nums text-right" style={{ color: "var(--saffron-dark)", fontWeight: 900 }}>{pct(notes?.final ?? null)}</td>
        <td className="font-mont tabular-nums text-right">{pct(notes?.defender ?? null)}</td>
        <td className="font-mont tabular-nums text-right">{pct(notes?.opponent ?? null)}</td>
        <td className="font-mont tabular-nums text-right">{pct(notes?.reporter ?? null)}</td>
        <td className="font-mont tabular-nums text-right" style={{ borderRight: "none" }}>{pct(notes?.report ?? null)}</td>
      </tr>
      <DetailRow open={open} colSpan={COLUMNS.length}>
        <DetailPart className="px-5 py-4">
          {passages.length === 0 ? (
            <p className="font-open text-sm italic" style={{ color: "var(--ink-faint)" }}>Aucun passage noté aux qualifications.</p>
          ) : (
            <ul className="space-y-2 font-open text-sm">
              {passages.map((r) => {
                const role = GRADED_ROLES.find((g) => r.oral[g].teamId === row.teamId)!;
                const set = r.oral[role];
                return (
                  <li key={r.passage.id}>
                    <span className="font-mont" style={{ fontWeight: 800, color: "var(--forest)" }}>{ROLE_PALETTE[role].label}, P{r.passage.problemNumber}</span>{" "}
                    <span style={{ color: "var(--ink-faint)" }}>({r.pool.label})</span> : {pct(percent(set))}
                    {set.notes.length > 0 && (
                      <span style={{ color: "var(--ink-soft)" }}>
                        {" "}({set.notes.map((n) => `${names.get(n.juryId) ?? "juré"} ${frNote(n.total)} / ${frNote(set.max)}`).join(", ")})
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </DetailPart>
      </DetailRow>
    </>
  );
}
