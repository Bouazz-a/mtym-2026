import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Alert, Btn, BrutalCard, Field, Input, Modal, PageHeader, PageLoading, PageMotion, SectionHeading, Segmented } from "@/features/shared/primitives";
import { CalendarIcon } from "@/features/shared/icons";
import { EmptyState, LoadError } from "@/features/shared/widgets";
import { queryState } from "@/features/shared/queryState";
import { useFinalists } from "@/features/shared/PhaseContext";
import { createCenterDay, deleteCenterDay, getCenterDays } from "@/lib/repositories/centerDayRepository";
import { clearFinaleDraw, drawFinale, getCeremony, reopenFinalists, startCeremony } from "@/lib/repositories/finaleRepository";
import { getPools } from "@/lib/repositories/poolRepository";
import { getTeams } from "@/lib/repositories/teamRepository";
import { closedCards } from "@/lib/services/ceremony";
import { inPhase } from "@/lib/services/phase";
import { defendedTwice } from "@/lib/services/finaleConflicts";
import type { CenterDay, Team } from "@/types";
import { formatDay } from "@/utils/labels";
import { ExportButton } from "./ExportButton";
import { PoolCard } from "./PoolsEditor";
import { useExport } from "./useExport";
import { useAction, TOURNAMENT_QUERIES } from "./useAction";

// The finale's « Tournoi » page: its two days (round 1, then round 2), the
// draw for the 36 finalists, in public, card by card (ceremony/CeremonyPage),
// or both rounds at once, and the pools of each round. A team that an edit by hand makes defend the
// same problem twice is named and marked (lib/services/finaleConflicts).

export function FinaleDrawPage() {
  const daysQ = useQuery({ queryKey: ["center-days"], queryFn: () => getCenterDays() });
  const poolsQ = useQuery({ queryKey: ["pools"], queryFn: () => getPools() });
  const teamsQ = useQuery({ queryKey: ["teams"], queryFn: () => getTeams() });
  const ceremonyQ = useQuery({ queryKey: ["finale-ceremony"], queryFn: () => getCeremony() });
  const navigate = useNavigate();
  const { finalists } = useFinalists();
  const [round, setRound] = useState(0);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmReopen, setConfirmReopen] = useState(false);
  const { run, busy, error } = useAction([...TOURNAMENT_QUERIES, ["finale-ceremony"], ["finalists"], ["criteria"], ["final-weights"]]);
  const exporter = useExport(async () => (await import("@/lib/services/finaleExport")).exportFinaleXlsx());

  if ([daysQ, poolsQ, teamsQ, ceremonyQ].some((q) => q.isLoading)) return <PageLoading />;
  const load = queryState(daysQ, poolsQ, teamsQ, ceremonyQ);
  if (load.failed) return <LoadError onRetry={load.retry} />;

  const days = (daysQ.data ?? []).filter((d) => d.center === "finale").sort((a, b) => a.date.localeCompare(b.date));
  const pools = inPhase(poolsQ.data ?? [], "finale");
  const teamById = new Map((teamsQ.data ?? []).map((t) => [t.id, t]));
  const finalistTeams = (finalists?.teamIds ?? []).map((id) => teamById.get(id)).filter((t): t is Team => Boolean(t));
  const drawn = pools.length > 0;
  const ready = days.length === 2 && finalistTeams.length > 0;
  const cards = ceremonyQ.data?.cards ?? [];
  const closed = ceremonyQ.data ? closedCards(ceremonyQ.data).length : 0;
  const running = !drawn && closed > 0; // the public draw is under way
  const shown = pools.filter((p) => p.round === round + 1);

  const twice = defendedTwice(pools);

  const clear = async () => {
    setConfirmClear(false);
    await run(clearFinaleDraw);
  };

  const startPublic = async () => {
    if (await run(startCeremony)) navigate("/tirage");
  };

  return (
    <PageMotion className="space-y-10">
      <PageHeader
        eyebrow="Finale"
        title="Tirage des deux tours"
        sub={drawn
          ? "Les poules des deux tours : qui défend, oppose et rapporte, à quelle heure."
          : "Déclarez les deux journées de la finale, puis ouvrez le tirage public : chaque équipe choisit une carte et découvre le problème qu'elle défend au tour 1. Le tour 2 se tire ensuite tout seul, au hasard, sauf qu'une équipe n'y défend jamais le même problème."}
      />

      {!drawn && (
        <section>
          <SectionHeading title="Journées de la finale" />
          <BrutalCard className="p-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {[0, 1].map((i) => (
                <DaySlot key={days[i]?.id ?? `new-${i}`} round={i + 1} day={days[i]} canAdd={days.length === i} drawn={drawn || running} />
              ))}
            </div>
            <p className="font-open text-sm" style={{ color: "var(--ink-soft)" }}>
              Trois passages par tour : 9:00, 10:20 et 11:40 (passage de 1 h, délibération de 20 min). Le tour 1 se joue le premier jour.
            </p>
          </BrutalCard>
        </section>
      )}

      <section className="space-y-4">
        {drawn ? (
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <Segmented options={days.map((day, i) => ({ value: i, label: `Tour ${i + 1}, ${formatDay(day.date)}` }))} value={round} onChange={setRound} />
            <div className="flex flex-wrap items-center gap-3">
              <ExportButton {...exporter} />
              <Btn variant="ghost" size="sm" disabled={busy} onClick={() => setConfirmClear(true)}>Effacer le tirage</Btn>
            </div>
          </div>
        ) : (
          <SectionHeading
            title="Tirage"
            right={
              <div className="flex flex-wrap gap-3">
                {running ? (
                  <Btn variant="danger" size="sm" disabled={busy} onClick={() => setConfirmClear(true)}>Annuler le tirage public</Btn>
                ) : (
                  <>
                    <Btn variant="danger" size="sm" disabled={busy} onClick={() => setConfirmReopen(true)}>Rouvrir la liste des finalistes</Btn>
                    <Btn variant="ghost" size="sm" disabled={busy || !ready} onClick={() => run(drawFinale)}>Tout tirer d'un coup</Btn>
                  </>
                )}
              </div>
            }
          />
        )}
        {error && <Alert>{error}</Alert>}
        {exporter.error && <Alert>{exporter.error}</Alert>}
        {twice.teamIds.length > 0 && (
          <Alert title="Problème défendu deux fois">
            {twice.teamIds.map((id) => teamById.get(id)?.quadrigram ?? "?").join(", ")} {twice.teamIds.length > 1 ? "défendent" : "défend"} le même problème aux deux tours, ce qui est interdit. Les passages concernés sont surlignés.
          </Alert>
        )}
        {!drawn ? (
          <EmptyState
            icon={CalendarIcon}
            title={running ? "Tirage public en cours" : "Pas encore de tirage"}
            sub={running
              ? `Cartes ouvertes : ${cards.length - closed} sur ${cards.length}. Les poules apparaîtront ici après la dernière.`
              : days.length !== 2
                ? "Déclarez d'abord les deux journées."
                : `${finalistTeams.length} cartes pour ${finalistTeams.length} finalistes. Le tirage s'ouvre sur une page à projeter ou à partager à l'écran.`}
            action={running
              ? <Btn onClick={() => navigate("/tirage")}>Reprendre le tirage public</Btn>
              : <Btn disabled={busy || !ready} onClick={startPublic}>Ouvrir le tirage public</Btn>}
          />
        ) : (
          <div className="pools-grid pools-grid--finale gap-6">
            {shown.map((pool) => (
              <PoolCard key={pool.id} pool={pool} teams={finalistTeams} otherPools={shown.filter((p) => p.id !== pool.id)} teamById={teamById} forbidden={twice.passageIds} />
            ))}
          </div>
        )}
      </section>

      {confirmReopen && (
        <Modal
          open
          title="Rouvrir la liste des finalistes ?"
          onClose={() => setConfirmReopen(false)}
          width="min(32rem, calc(100vw - 2rem))"
          footer={
            <>
              <Btn variant="ghost" onClick={() => setConfirmReopen(false)}>Non</Btn>
              <Btn variant="danger" onClick={() => { setConfirmReopen(false); void run(reopenFinalists); }}>Rouvrir</Btn>
            </>
          }
        >
          <p className="font-open text-sm">
            Les qualifications redeviennent modifiables. Les critères de la finale (partie B comprise) et ses coefficients sont supprimés.
          </p>
        </Modal>
      )}

      {confirmClear && (
        <Modal
          open
          title={running ? "Annuler le tirage public ?" : "Effacer le tirage de la finale ?"}
          onClose={() => setConfirmClear(false)}
          width="min(32rem, calc(100vw - 2rem))"
          footer={
            <>
              <Btn variant="ghost" onClick={() => setConfirmClear(false)}>Non</Btn>
              <Btn variant="danger" onClick={clear}>{running ? "Annuler le tirage" : "Effacer"}</Btn>
            </>
          }
        >
          <p className="font-open text-sm">
            {running
              ? `Ce qui a été tiré est oublié (cartes ouvertes : ${cards.length - closed}). Un nouveau tirage public repartira de zéro, avec d'autres cartes.`
              : "Les poules des deux tours disparaissent. Les journées et les duos restent, les duos sans passage."}
          </p>
        </Modal>
      )}
    </PageMotion>
  );
}

// One day of the finale: its date, or a field to declare it
function DaySlot({ round, day, canAdd, drawn }: { round: number; day?: CenterDay; canAdd: boolean; drawn: boolean }) {
  const [date, setDate] = useState("");
  const { run, busy, error } = useAction(TOURNAMENT_QUERIES);
  return (
    <div>
      <Field label={`Tour ${round}`}>
        {day ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="font-mont" style={{ fontWeight: 800, color: "var(--forest)" }}>{formatDay(day.date)}</span>
            {!drawn && <Btn variant="ghost" size="sm" disabled={busy} onClick={() => run(() => deleteCenterDay(day.id))}>Retirer</Btn>}
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <Input type="date" value={date} disabled={!canAdd} onChange={(e) => setDate(e.target.value)} />
            <Btn variant="ghost" size="sm" disabled={!canAdd || !date || busy} onClick={() => run(() => createCenterDay("finale", date))}>Ajouter</Btn>
          </div>
        )}
      </Field>
      {error && <div className="mt-2"><Alert>{error}</Alert></div>}
    </div>
  );
}
