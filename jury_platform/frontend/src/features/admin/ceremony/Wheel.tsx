import { useEffect, useRef, useState } from "react";
import { Wheel as SpinWheel } from "@/vendor/spin-wheel/spin-wheel.js";
import { useMediaQuery } from "@/features/shared/useMediaQuery";
import type { Team } from "@/types";
import { WHEEL_EASE, WHEEL_SECONDS, cubicBezier } from "./timing";

// The wheel that calls the next team, on the whole screen (spin-wheel, by
// CrazyTim, MIT, copied in src/vendor: its npm package pulls a native canvas
// library for Node that the browser doesn't need). It lands on the team the server's call order gives, drawn at
// random when the public draw started: it shows the draw, it doesn't make it.
// The slices are in alphabetical order, so they say nothing of the order.

const SLICES = ["#244b3a", "#2f6049"]; // --forest-soft and a lighter green
const REVOLUTIONS = 5;

export function Wheel({ teams, winner, onDone }: {
  teams: Team[]; // the teams still waiting, the winner among them
  winner: Team;
  onDone: () => void;
}) {
  const still = useMediaQuery("(prefers-reduced-motion: reduce)");
  const boxRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<HTMLDivElement>(null);
  const skipRef = useRef<() => void>(() => {});
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [stopped, setStopped] = useState(still); // reduced motion: already where it lands
  const slices = [...teams].sort((a, b) => a.quadrigram.localeCompare(b.quadrigram));
  const index = slices.findIndex((t) => t.id === winner.id);

  useEffect(() => {
    let target = 0;
    const wheel = new SpinWheel(boxRef.current!, {
      items: slices.map((t) => ({ label: t.quadrigram })),
      itemBackgroundColors: SLICES,
      itemLabelColors: ["#faf7ee"],
      itemLabelFont: '"Montserrat Variable", Montserrat, sans-serif',
      // As wide as its slice allows (sizes are in px of a 500 px wheel), so
      // that 36 names don't run into each other
      itemLabelFontSizeMax: Math.min(44, ((2 * Math.PI * 250 * 0.72) / slices.length) * 0.7),
      itemLabelRadius: 0.92,
      itemLabelRadiusMax: 0.3,
      itemLabelAlign: "right",
      lineColor: "#122019",
      lineWidth: 1.5,
      borderColor: "#f6a806",
      borderWidth: 6,
      isInteractive: false, // only the server's order decides
      // Redrawn at every frame, on the processor in Firefox: at one pixel per
      // CSS pixel it turns steadily (measured, 2880x1800), a little softer on
      // a sharp laptop screen, the same on a projector
      pixelRatio: 1,
      // A flick of the pointer at each slice that passes it
      onCurrentIndexChange: () => pointerRef.current?.animate([{ rotate: "-16deg" }, { rotate: "0deg" }], { duration: 140, easing: "ease-out" }),
      onSpin: (e) => (target = e.targetRotation ?? target),
      onRest: () => stop(),
    });
    // The winner's slice turns saffron
    const stop = () => {
      Object.assign(wheel.items[index], { backgroundColor: "#f6a806", labelColor: "#122019" });
      setStopped(true);
    };
    skipRef.current = () => {
      wheel.stop();
      wheel.rotation = target;
      stop();
    };
    if (still) {
      wheel.spinToItem(index, 0, true, 0);
      stop();
    }
    else wheel.spinToItem(index, WHEEL_SECONDS * 1000, true, REVOLUTIONS, 1, (n) => cubicBezier(WHEEL_EASE, n));
    return () => wheel.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one wheel per call: the overlay is mounted again for the next team
  }, []);

  useEffect(() => {
    if (stopped) buttonRef.current?.focus();
  }, [stopped]);

  return (
    <div className="ceremony-wheel" role="dialog" aria-modal="true" aria-label="Tirage de l'équipe suivante">
      <div className="ceremony-wheel-stage" aria-hidden>
        <div className="ceremony-wheel-disc">
          <div ref={boxRef} className="ceremony-wheel-canvas" />
          <div ref={pointerRef} className="ceremony-wheel-pointer" />
        </div>
      </div>
      <div className="ceremony-verdict">
        <p role="status">{stopped ? <><strong>{winner.quadrigram}</strong> choisit sa carte</> : "La roue désigne l'équipe suivante"}</p>
        <p className="ceremony-where">{stopped ? winner.name : `${slices.length} équipes attendent leur tour`}</p>
        {stopped
          ? <button ref={buttonRef} type="button" className="ceremony-open" onClick={onDone}>Aux cartes</button>
          : <button type="button" className="ceremony-link" onClick={() => skipRef.current()}>Passer l'animation</button>}
      </div>
    </div>
  );
}
