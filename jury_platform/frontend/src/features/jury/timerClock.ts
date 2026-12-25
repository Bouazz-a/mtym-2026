// The countdown of a role's speaking time (RoleTimer.tsx)

export const ROLE_MINUTES = { defender: 15, opponent: 10, reporter: 10 } as const;

export interface TimerState {
  startedAt: number | null; // running since (ms), null when paused
  spent: number; // ms counted before that
}
export const STOPPED: TimerState = { startedAt: null, spent: 0 };

export const remaining = (s: TimerState, total: number, now: number) => total - s.spent - (s.startedAt === null ? 0 : now - s.startedAt);

// "14:59", and "+0:42" once the time is over
export function clock(ms: number): string {
  const secs = ms > 0 ? Math.ceil(ms / 1000) : Math.floor(-ms / 1000);
  const text = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  return ms > 0 || secs === 0 ? text : `+${text}`;
}
