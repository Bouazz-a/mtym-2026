import { useEffect, useState } from "react";
import { Btn } from "@/features/shared/primitives";
import { ClockIcon } from "@/features/shared/icons";
import { clock, remaining, STOPPED, type TimerState } from "./timerClock";

// A countdown of the time a role has to speak, on its oral card: it starts,
// pauses and resets by hand, and keeps counting past zero, in red. Kept in
// the browser per passage and role, so a reload or a locked phone doesn't
// lose it.

function load(key: string): TimerState {
  try {
    const s = JSON.parse(window.localStorage.getItem(key) ?? "null");
    return s && typeof s.spent === "number" ? s : STOPPED;
  } catch {
    return STOPPED;
  }
}

export function RoleTimer({ storageKey, minutes }: { storageKey: string; minutes: number }) {
  const total = minutes * 60_000;
  const [state, setState] = useState<TimerState>(() => load(storageKey));
  const [now, setNow] = useState(() => Date.now());
  const running = state.startedAt !== null;

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [running]);

  const save = (next: TimerState) => {
    setState(next);
    setNow(Date.now());
    try {
      if (next.startedAt === null && next.spent === 0) window.localStorage.removeItem(storageKey);
      else window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // private browsing: the timer still runs, it just isn't kept
    }
  };
  const toggle = () => {
    const t = Date.now();
    save(running ? { startedAt: null, spent: state.spent + t - state.startedAt! } : { startedAt: t, spent: state.spent });
  };

  const left = remaining(state, total, now);
  const color = left < 0 ? "var(--clay)" : left <= 60_000 ? "var(--saffron-dark)" : "var(--forest)";
  const started = running || state.spent > 0;
  return (
    <div className="space-y-2">
      <div className="flex items-baseline gap-3" style={{ color }}>
        <span className="inline-flex items-center gap-2 self-center">
          <ClockIcon size="1rem" />
          <span role="timer" aria-label={`Temps de parole, ${minutes} minutes`} className="font-mont tabular-nums text-xl" style={{ fontWeight: 900 }}>
            {clock(left)}
          </span>
        </span>
        <span className="font-open text-sm" style={{ fontWeight: 600 }}>
          {left < 0 ? "Temps dépassé" : <span style={{ color: "var(--ink-faint)", fontWeight: 400 }}>sur {minutes} min</span>}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <Btn variant={running ? "ghost" : "forest"} size="sm" onClick={toggle}>
          {running ? "Pause" : started ? "Reprendre" : "Démarrer"}
        </Btn>
        {started && (
          <Btn variant="ghost" size="sm" onClick={() => save(STOPPED)}>
            Remettre à zéro
          </Btn>
        )}
      </div>
    </div>
  );
}
