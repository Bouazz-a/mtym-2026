import { createContext, useContext, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { getFinalists } from "@/lib/repositories/finaleRepository";
import type { Phase } from "@/types";
import { useSession } from "./SessionContext";

// Which event a page shows: the finale, or the qualifiers. Once the finale
// has started (its finalists are fixed) the qualifiers are an archive, read
// only: their pages render under /archives with readOnly set, and hide what
// would change them (the server refuses it anyway).

interface PhaseValue {
  phase: Phase;
  readOnly: boolean;
}

const PhaseContext = createContext<PhaseValue>({ phase: "qualifs", readOnly: false });

export function PhaseProvider({ phase, readOnly = false, children }: { phase: Phase; readOnly?: boolean; children: ReactNode }) {
  return <PhaseContext.Provider value={{ phase, readOnly }}>{children}</PhaseContext.Provider>;
}

export const usePhase = () => useContext(PhaseContext);

// The finalists, for admins (the list is theirs only): null before the finale
export function useFinalists() {
  const { role } = useSession();
  const q = useQuery({ queryKey: ["finalists"], queryFn: getFinalists, enabled: role === "admin", staleTime: 60_000 });
  return { finalists: q.data ?? null, started: !!q.data, isLoading: role === "admin" && q.isLoading };
}

// « Qualifications 2026, archive en lecture seule », above every archive page
export function ArchiveBanner() {
  return (
    <div
      role="status"
      className="font-mont uppercase tracking-widest text-tiny mb-6 px-4 py-2.5"
      style={{ background: "var(--forest)", color: "var(--paper)", fontWeight: 700, boxShadow: "2px 2px 0 0 var(--saffron)" }}
    >
      Qualifications 2026, archive en lecture seule
    </div>
  );
}
