import type { Center, Phase } from "@/types";

// The pools of one phase: the finale's sit on the finale's days, every other
// pool is a qualifier one. Every qualifier page reads its pools through here,
// so the finale never shows in the archive's notes, results or exports.
export function inPhase<T extends { centerDay?: { center: Center } | null }>(pools: T[], phase: Phase): T[] {
  return pools.filter((p) => (p.centerDay?.center === "finale") === (phase === "finale"));
}
