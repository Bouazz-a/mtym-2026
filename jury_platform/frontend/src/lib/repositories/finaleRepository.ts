import type { Ceremony, FinaleFiles, FinalistList, PoolDetails } from "@/types";
import { apiFetch } from "@/lib/api/client";

// The finale: its 36 finalists (fixing them switches the platform over to
// the finale and locks the qualifiers) and the draw of its two rounds.

// The files the national import brought, per team that filed any
export function getFinaleFiles(): Promise<FinaleFiles[]> {
  return apiFetch<FinaleFiles[]>("/finale/files");
}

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

// Both rounds at once
export function drawFinale(): Promise<PoolDetails[]> {
  return apiFetch("/finale/draw", { method: "POST" });
}

// Both rounds' pools and the public draw, running or done
export function clearFinaleDraw(): Promise<void> {
  return apiFetch<void>("/finale/draw", { method: "DELETE" });
}

// ─── The public draw ──────────────────────────────────────────────────

export function getCeremony(): Promise<Ceremony | null> {
  return apiFetch<Ceremony | null>("/finale/ceremony");
}

export function startCeremony(): Promise<Ceremony> {
  return apiFetch<Ceremony>("/finale/ceremony", { method: "POST" });
}

// The last card also saves round 1 and draws round 2
export function openCard(number: number, teamId: string): Promise<Ceremony> {
  return apiFetch<Ceremony>(`/finale/ceremony/cards/${number}`, { method: "POST", body: { teamId } });
}
