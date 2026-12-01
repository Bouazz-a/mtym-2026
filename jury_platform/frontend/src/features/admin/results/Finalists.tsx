import { useState } from "react";
import { Alert, Btn, BrutalCard, Modal } from "@/features/shared/primitives";
import { fixFinalists } from "@/lib/repositories/finaleRepository";
import { FINALISTS, finalistCut } from "@/lib/services/finalists";
import { frNote } from "@/lib/services/gradingService";
import type { Standing } from "@/lib/services/standings";
import type { Team } from "@/types";
import { useAction } from "../useAction";

// Above the Classements table, before the finale: the 36 finalists the
// final grade gives, and the button that fixes them. Fixing them switches
// the platform over to the finale and makes the qualifiers read only
// (backend routes/finale.ts). A tie across the cut is never settled
// silently: the admin ticks which of the tied teams go in.

const TOUCHED = [["finalists"], ["criteria"], ["final-weights"], ["audit-log"]];
const pct = (p: number) => `${frNote(Math.round(p * 10) / 10)} %`;

export function FinalistsPanel({ list, teamById }: { list: Standing[]; teamById: Map<string, Team> }) {
  const cut = finalistCut(list);
  const tiedIds = new Set(cut.tied.map((s) => s.teamId));
  const sure = cut.teamIds.filter((id) => !tiedIds.has(id)); // above the shared grade
  const [picked, setPicked] = useState<Set<string>>(() => new Set()); // none: the admin chooses
  const [confirming, setConfirming] = useState(false);
  const chosen = [...sure, ...cut.tied.map((s) => s.teamId).filter((id) => picked.has(id))];
  const quad = (id: string) => teamById.get(id)?.quadrigram ?? "?";
  const short = cut.teamIds.length < FINALISTS;

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <BrutalCard withCorners={false} className="p-5 mb-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="font-mont text-tiny uppercase tracking-widest" style={{ color: "var(--saffron-dark)", fontWeight: 800 }}>
            Finale
          </div>
          <p className="font-open text-sm mt-1" style={{ color: "var(--ink)" }}>
            {short
              ? `Seulement ${cut.teamIds.length} équipes ont une note finale : il en faut ${FINALISTS}.`
              : <>{FINALISTS} finalistes, dernière note retenue : <strong className="font-mont tabular-nums">{pct(cut.cutGrade!)}</strong>.</>}
          </p>
        </div>
        <Btn disabled={short || chosen.length !== FINALISTS} onClick={() => setConfirming(true)}>
          Arrêter la liste des finalistes
        </Btn>
      </div>

      {cut.tied.length > 0 && (
        <div className="mt-4">
          <Alert tone="warning" title={`Égalité à la ${FINALISTS}e place (${pct(cut.cutGrade!)})`}>
            <p className="mb-2">
              Cochez les équipes qui entrent en finale : {FINALISTS - sure.length} sur {cut.tied.length} ({chosen.length} finalistes cochées sur {FINALISTS}).
            </p>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {cut.tied.map((s) => (
                <label key={s.teamId} className="inline-flex items-center gap-2 font-mont" style={{ fontWeight: 700 }}>
                  <input type="checkbox" checked={picked.has(s.teamId)} onChange={() => toggle(s.teamId)} />
                  {quad(s.teamId)}
                </label>
              ))}
            </div>
          </Alert>
        </div>
      )}

      {confirming && <ConfirmModal ids={chosen} quad={quad} onClose={() => setConfirming(false)} />}
    </BrutalCard>
  );
}

function ConfirmModal({ ids, quad, onClose }: { ids: string[]; quad: (id: string) => string; onClose: () => void }) {
  const { run, busy, error } = useAction(TOUCHED);
  const fix = async () => {
    if (await run(() => fixFinalists(ids))) onClose();
  };
  return (
    <Modal
      open
      title="Arrêter la liste des finalistes ?"
      onClose={onClose}
      width="min(36rem, calc(100vw - 2rem))"
      footer={
        <>
          <Btn variant="ghost" disabled={busy} onClick={onClose}>Annuler</Btn>
          <Btn disabled={busy} onClick={fix}>{busy ? "Enregistrement..." : "Arrêter la liste"}</Btn>
        </>
      }
    >
      <div className="space-y-4 font-open text-sm" style={{ color: "var(--ink)" }}>
        <p>
          La plateforme passe à la finale. Les qualifications deviennent une archive en lecture seule : plus aucune note, poule,
          duo ou liste des qualifications ne pourra changer. La liste peut être rouverte tant que le tirage de la finale n'est pas fait.
        </p>
        <p style={{ color: "var(--ink-soft)" }}>{ids.map(quad).join(", ")}</p>
        {error && <Alert>{error}</Alert>}
      </div>
    </Modal>
  );
}
