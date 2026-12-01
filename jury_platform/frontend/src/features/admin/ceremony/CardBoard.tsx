import type { CSSProperties } from "react";
import { PROBLEM_COLOR } from "@/lib/services/ceremony";
import type { CeremonyCard, Team } from "@/types";

// The 36 cards. A closed one shows its number alone; an open one the team,
// the problem it defends, its pool and its time; once everything is drawn,
// the problems of both rounds (round 2 unfolds in a wave).

const face = (problem: number) => ({ background: PROBLEM_COLOR[problem] }) as CSSProperties;

export function CardBoard({ cards, teamById, timeOf, selected, justOpened, round2, disabled, onSelect }: {
  cards: CeremonyCard[];
  teamById: Map<string, Team>;
  timeOf: (slot: number) => string;
  selected: number | null;
  justOpened: number | null; // turns over
  round2: Map<string, number> | null; // team -> its problem, once both rounds are drawn
  disabled: boolean;
  onSelect: (number: number) => void;
}) {
  return (
    <ul className="ceremony-board" aria-label="Les cartes">
      {cards.map((card, i) => {
        if (card.teamId === null || card.problemNumber === null) {
          return (
            <li key={card.number}>
              <button
                type="button"
                className="ceremony-card ceremony-card--closed"
                aria-pressed={selected === card.number}
                aria-label={`Carte ${card.number}`}
                disabled={disabled}
                onClick={() => onSelect(card.number)}
              >
                {card.number}
              </button>
            </li>
          );
        }
        const quad = teamById.get(card.teamId)?.quadrigram ?? "?";
        const second = round2?.get(card.teamId);
        if (second !== undefined) {
          return (
            <li key={card.number} className="ceremony-card ceremony-card--both" style={{ ["--turn" as string]: i }}>
              <strong>{quad}</strong>
              <span style={face(card.problemNumber)}><small>Tour 1</small> P{card.problemNumber}</span>
              <span style={face(second)}><small>Tour 2</small> P{second}</span>
            </li>
          );
        }
        return (
          <li key={card.number} className={`ceremony-card ceremony-card--open${justOpened === card.number ? " ceremony-card--turn" : ""}`} style={face(card.problemNumber)}>
            <small>Carte {card.number}</small>
            <strong>{quad}</strong>
            <span>P{card.problemNumber}</span>
            <small>{card.pool}, {timeOf(card.slot ?? 1)}</small>
          </li>
        );
      })}
    </ul>
  );
}
