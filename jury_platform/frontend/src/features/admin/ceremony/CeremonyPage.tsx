import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Btn, PageLoading } from "@/features/shared/primitives";
import { LoadError } from "@/features/shared/widgets";
import { queryState } from "@/features/shared/queryState";
import { usePageTitle } from "@/features/shared/usePageTitle";
import AppLogo from "@/assets/MTYM2.svg";
import { getCenterDays } from "@/lib/repositories/centerDayRepository";
import { getCeremony, openCard } from "@/lib/repositories/finaleRepository";
import { getPools } from "@/lib/repositories/poolRepository";
import { getTeams } from "@/lib/repositories/teamRepository";
import { calledTeam, closedCards, isDone, leftByProblem, PROBLEM_COLOR, randomCard, waitingTeams } from "@/lib/services/ceremony";
import { ServiceError } from "@/lib/services/errors";
import { inPhase } from "@/lib/services/phase";
import type { Ceremony, CeremonyCard, Team } from "@/types";
import { formatDay } from "@/utils/labels";
import { slotTime } from "@/utils/schedule";
import { useAction } from "../useAction";
import { CardBoard } from "./CardBoard";
import type { Campus } from "./campus";
import { CampusStage, Reveal } from "./Reveal";
import { Wheel } from "./Wheel";

// The public draw of the finale, on a screen everyone watches (projected or
// shared): a page of its own, without the platform's bars. An admin drives
// it: a wheel calls the next team, the team says a number, the admin chooses
// the card, then opens it. Choosing and opening are two gestures: a slip reveals nothing. The
// server alone knows what is behind a card (backend services/finaleCeremony.ts),
// and draws round 2 with the last one.

const CEREMONY = ["finale-ceremony"];

export function CeremonyPage() {
  usePageTitle("Tirage public");
  const queryClient = useQueryClient();
  const ceremonyQ = useQuery({ queryKey: CEREMONY, queryFn: () => getCeremony() });
  const teamsQ = useQuery({ queryKey: ["teams"], queryFn: () => getTeams() });
  const daysQ = useQuery({ queryKey: ["center-days"], queryFn: () => getCenterDays() });
  const ended = ceremonyQ.data ? isDone(ceremonyQ.data) : false; // known before the last card is revealed
  const poolsQ = useQuery({ queryKey: ["pools"], queryFn: () => getPools(), enabled: ended });

  const [asked, setAsked] = useState<string | null>(null); // a team called out of order
  const [spun, setSpun] = useState<string | null>(null); // the team the wheel has shown
  const [wheel, setWheel] = useState(false);
  const focusOnArrival = useCallback((el: HTMLElement | null) => el?.focus(), []); // once, as it appears
  const [selected, setSelected] = useState<number | null>(null);
  const [reveal, setReveal] = useState<{ card: CeremonyCard; team: Team | undefined } | null>(null);
  // The cards as everyone saw them when « Ouvrir » was pressed: the page goes
  // on showing them until the reveal is over, or it would give the card away
  const [held, setHeld] = useState<Ceremony | null>(null);
  const [justOpened, setJustOpened] = useState<number | null>(null);
  const { run, busy, error, clearError } = useAction([["audit-log"]]);
  const [sound, setSound] = useState(false);
  const openRef = useRef<HTMLButtonElement>(null);
  const campus = useRef<Campus | null>(null);

  // Once a card is chosen, Enter opens it
  useEffect(() => {
    if (selected === null) return;
    openRef.current?.focus();
    campus.current?.prepare(selected);
  }, [selected]);

  if ([ceremonyQ, teamsQ, daysQ].some((q) => q.isLoading)) return <div className="ceremony"><PageLoading /></div>;
  const load = queryState(ceremonyQ, teamsQ, daysQ);
  if (load.failed) return <div className="ceremony"><LoadError onRetry={load.retry} /></div>;
  const ceremony = held ?? ceremonyQ.data;
  if (!ceremony) return <Navigate to="/tournoi" replace />;

  const done = isDone(ceremony);
  const teamById = new Map((teamsQ.data ?? []).map((t) => [t.id, t]));
  const quad = (id: string) => teamById.get(id)?.quadrigram ?? "?";
  const day1 = (daysQ.data ?? []).filter((d) => d.center === "finale").sort((a, b) => a.date.localeCompare(b.date))[0];
  const timeOf = (slot: number) => slotTime(day1, slot)?.start ?? "";
  const calledId = calledTeam(ceremony, asked);
  const called = calledId ? teamById.get(calledId) : undefined;
  const waiting = waitingTeams(ceremony);
  // Known once the wheel has shown it, or the admin called it, or it is the last
  const known = calledId !== null && (calledId === spun || calledId === asked || waiting.length === 1);
  const byName = (ids: string[]) => [...ids].sort((a, b) => quad(a).localeCompare(quad(b))); // says nothing of the order
  const closed = closedCards(ceremony);

  // Round 2, once drawn and everyone has seen the last card
  const second = inPhase(poolsQ.data ?? [], "finale").filter((p) => p.round === 2).flatMap((p) => p.passages);
  const round2 = done && second.length > 0 ? new Map(second.map((p) => [p.defenderTeamId, p.problemNumber])) : null;

  const choose = (number: number | null) => {
    clearError();
    setSelected((was) => (was === number ? null : number));
  };

  const open = async () => {
    if (selected === null || !calledId) return;
    setHeld(ceremony);
    const next = await run(async () => {
      try {
        return await openCard(selected, calledId);
      } catch (err) {
        void queryClient.invalidateQueries({ queryKey: CEREMONY }); // opened elsewhere, perhaps
        if (err instanceof ServiceError) throw err;
        throw new ServiceError(`La connexion a été perdue. Si la carte ${selected} est encore fermée, ouvrez-la de nouveau.`);
      }
    });
    if (!next) {
      setHeld(null);
      setSelected(null);
      return;
    }
    const card = next.cards.find((c) => c.number === selected)!;
    setReveal({ card, team: called });
    queryClient.setQueryData(CEREMONY, next);
    if (isDone(next)) await queryClient.invalidateQueries({ queryKey: ["pools"] });
  };

  const closeReveal = () => {
    setJustOpened(reveal?.card.number ?? null);
    setReveal(null);
    setHeld(null);
    setSelected(null);
    setAsked(null);
  };

  return (
    <div className="ceremony">
      <div className="ceremony-stage" inert={reveal !== null || wheel}>
        <header className="ceremony-bar">
          <img src={AppLogo} alt="MTYM" className="ceremony-logo" />
          <p className="ceremony-title">Finale, {done ? "les deux tours" : "tirage du tour 1"}</p>
          <p className="ceremony-count">{ceremony.cards.length - closed.length} / {ceremony.cards.length} cartes ouvertes</p>
          <button type="button" className="ceremony-link ceremony-sound" onClick={() => setSound(!sound)}>{sound ? "Couper le son" : "Activer le son"}</button>
          <Fullscreen />
          <Link to="/tournoi" className="ceremony-link">Quitter</Link>
        </header>

        <main className="ceremony-main">
          <section className="ceremony-call" aria-live="polite">
            {done ? (
              <>
                <h1 className="ceremony-end">Les deux tours sont tirés</h1>
                <p className="ceremony-ask">
                  Le tour 2 a été tiré au hasard : aucune équipe n'y défend le même problème qu'au tour 1. Chaque carte montre les deux problèmes de l'équipe.
                </p>
                <div className="ceremony-actions"><Link to="/tournoi" className="ceremony-open">Voir les poules</Link></div>
              </>
            ) : (
              <>
                <h1>{known ? called?.quadrigram : "?"}</h1>
                <p className="ceremony-name">{known ? called?.name : "Quelle équipe choisit maintenant ?"}</p>
                <p className="ceremony-ask">
                  {!known
                    ? `La roue désigne l'une des ${waiting.length} équipes qui attendent.`
                    : selected === null ? `Choisissez l'une des ${closed.length} cartes fermées.` : `Vous avez choisi la carte ${selected}.`}
                </p>
                <div className="ceremony-actions">
                  {!known ? (
                    <button ref={focusOnArrival} type="button" className="ceremony-open" disabled={busy} onClick={() => setWheel(true)}>Tourner la roue</button>
                  ) : selected === null ? (
                    <Btn variant="ghostDark" size="sm" disabled={busy} onClick={() => choose(randomCard(ceremony))}>Carte au hasard</Btn>
                  ) : (
                    <>
                      <button ref={openRef} type="button" className="ceremony-open" disabled={busy} onClick={open}>
                        {busy ? "Ouverture..." : `Ouvrir la carte ${selected}`}
                      </button>
                      <Btn variant="ghostDark" size="sm" disabled={busy} onClick={() => choose(null)}>Changer</Btn>
                    </>
                  )}
                </div>
                {error && <Alert>{error}</Alert>}
              </>
            )}
          </section>

          <CardBoard
            cards={ceremony.cards}
            teamById={teamById}
            timeOf={timeOf}
            selected={selected}
            justOpened={justOpened}
            round2={round2}
            disabled={busy || !known}
            onSelect={choose}
          />

          {!done && (
            <aside className="ceremony-side">
              <p id="ceremony-left">Cartes encore fermées</p>
              <dl className="ceremony-left" aria-labelledby="ceremony-left">
                {leftByProblem(ceremony).map(([problem, left]) => (
                  <div key={problem}>
                    <dt style={{ background: PROBLEM_COLOR[problem] }}>P{problem}</dt>
                    <dd>{left}</dd>
                  </div>
                ))}
              </dl>
              <p className="ceremony-next">{waiting.length > 1 ? `${waiting.length} équipes attendent leur tour` : "Dernière équipe"}</p>
              {waiting.length > 1 && (
                <label className="ceremony-other">
                  <span>Appeler une autre équipe</span>
                  <select value={known ? calledId ?? "" : ""} disabled={busy} onChange={(e) => { setAsked(e.target.value); setSelected(null); }}>
                    {!known && <option value="" disabled>Choisir une équipe</option>}
                    {byName(waiting).map((id) => <option key={id} value={id}>{quad(id)} ({teamById.get(id)?.name ?? ""})</option>)}
                  </select>
                </label>
              )}
            </aside>
          )}
        </main>
      </div>

      {!done && <CampusStage ref={campus} />}
      {wheel && called && (
        <Wheel
          teams={waiting.map((id) => teamById.get(id)).filter((t): t is Team => Boolean(t))}
          winner={called}
          onDone={() => { setSpun(called.id); setWheel(false); }}
        />
      )}
      {reveal && (
        <Reveal
          key={reveal.card.number}
          campus={campus}
          card={reveal.card}
          team={reveal.team}
          where={`Poule ${reveal.card.pool}, passage de ${timeOf(reveal.card.slot ?? 1)}${day1 ? `, ${formatDay(day1.date)}` : ""}`}
          next={ended ? "Découvrir le tour 2" : "Équipe suivante"}
          sound={sound}
          onClose={closeReveal}
        />
      )}
    </div>
  );
}

function Fullscreen() {
  const [on, setOn] = useState(() => document.fullscreenElement !== null);
  useEffect(() => {
    const follow = () => setOn(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", follow);
    return () => document.removeEventListener("fullscreenchange", follow);
  }, []);
  if (!document.fullscreenEnabled) return null;
  const toggle = () => (on ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  return <button type="button" className="ceremony-link ceremony-fullscreen" onClick={toggle}>{on ? "Quitter le plein écran" : "Plein écran"}</button>;
}
