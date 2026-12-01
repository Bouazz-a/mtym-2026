import { useEffect, useRef, useState, type RefObject } from "react";
import windSound from "@/assets/ceremony/wind.ogg";
import { useMediaQuery } from "@/features/shared/useMediaQuery";
import { PROBLEM_COLOR } from "@/lib/services/ceremony";
import type { CeremonyCard, Team } from "@/types";
import { createCampus, type Campus } from "./campus";

// Where the cards are revealed: always on the page, over the board, and almost
// transparent between two cards (campus.ts says why). Only a picture: the
// words are in the dialog over it.
export function CampusStage({ ref }: { ref: RefObject<Campus | null> }) {
  const stageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const campus = createCampus(stageRef.current!);
    ref.current = campus;
    return () => {
      ref.current = null;
      campus.remove();
    };
  }, [ref]);
  return <div ref={stageRef} aria-hidden className="ceremony-campus" />;
}

// The screen goes to the card: behind a squall, its number becomes the problem
export function Reveal({ campus, card, team, where, next, sound, onClose }: {
  campus: RefObject<Campus | null>;
  card: CeremonyCard;
  team: Team | undefined;
  where: string;
  next: string;
  sound: boolean;
  onClose: () => void;
}) {
  const still = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [shown, setShown] = useState(false);
  const [plain, setPlain] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const quad = team?.quadrigram ?? "?";
  const number = card.number;
  const problem = card.problemNumber ?? 0;

  useEffect(() => {
    let left = false;
    const scene = campus.current;
    // Whatever becomes of the picture, the draw goes on
    void Promise.resolve(scene?.play(number, problem, still) ?? false).then((played) => {
      if (left) return;
      setPlain(!played);
      setShown(true);
    });
    return () => {
      left = true;
      scene?.rest();
    };
  }, [campus, number, problem, still]);

  useEffect(() => {
    if (!sound || still) return;
    const wind = new Audio(windSound);
    wind.volume = 0.7;
    wind.play().catch(() => {}); // the browser may refuse it
    return () => wind.pause();
  }, [sound, still]);

  useEffect(() => {
    if (shown) buttonRef.current?.focus();
  }, [shown]);

  return (
    // A click on the picture leaves the focus on the button: Enter still goes on
    <div
      className={`ceremony-reveal ${plain ? "ceremony-reveal--plain" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Carte ${number}, ${quad}`}
      onMouseDown={(e) => e.target instanceof Element && !e.target.closest("button, a") && e.preventDefault()}
    >
      {plain && <p aria-hidden className="ceremony-plain" style={{ color: PROBLEM_COLOR[problem] }}>P{problem}</p>}
      <div className="ceremony-verdict">
        <p role="status">{shown ? <><strong>{quad}</strong> défend le problème {problem}</> : `${quad} ouvre la carte ${number}`}</p>
        <p className="ceremony-where">{shown ? where : team?.name}</p>
        {shown
          ? <button ref={buttonRef} type="button" className="ceremony-open" onClick={onClose}>{next}</button>
          : <button type="button" className="ceremony-link" onClick={() => campus.current?.skip()}>Passer l'animation</button>}
      </div>
      {!plain && (
        <p className="ceremony-credit">
          Al Akhawayn, Ifrane. Peint d'après des photos modifiées
          de <Source href="https://commons.wikimedia.org/wiki/File:Snowy_academic_area.jpg">Sami Berrakhla</Source> et <Source href="https://commons.wikimedia.org/wiki/File:Ifrane_after_snow.jpg">KatyZita</Source> (<Source href="https://creativecommons.org/licenses/by-sa/4.0/deed.fr">CC BY-SA 4.0</Source>).
        </p>
      )}
    </div>
  );
}

const Source = ({ href, children }: { href: string; children: string }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>;
