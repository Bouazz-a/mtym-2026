import type { FinalistList } from "@/types";
import { apiFetch } from "@/lib/api/client";

// The finale: its 36 finalists (fixing them switches the platform over to
// the finale and locks the qualifiers).

export function getFinalists(): Promise<FinalistList | null> {
  return apiFetch<FinalistList | null>("/finale/finalists");
}

export function fixFinalists(teamIds: string[]): Promise<FinalistList> {
  return apiFetch<FinalistList>("/finale/finalists", { method: "PUT", body: { teamIds } });
}

// Only before the finale draw
export function reopenFinalists(): Promise<void> {
  return apiFetch<void>("/finale/finalists", { method: "DELETE" });
}
