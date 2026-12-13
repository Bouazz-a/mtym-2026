// When everything happens in the reveal of the public draw (campus.ts), in
// seconds.

// The card's number stands a moment in the night, then a squall crosses the
// screen; morning and the problem are there behind it
export const TOTAL = 2.6;
export const SQUALL = [0.75, 1.4, 2.1, 3.5] as const; // it rises, blows, dies down
export const FRONT = [1.15, 2.5] as const; // its cloud crosses the screen
export const FRONT_EASE = [0.4, 0.1, 0.5, 0.95] as const; // a cubic-bezier
export const SWAP = 1.759; // the cloud is in the middle: the letters change behind it
// Then the snow settles on them: a little, more, all of it
export const SETTLE = [
  { from: 2.3, to: 3.2 },
  { from: 3, to: 4.6 },
  { from: 4.4, to: 6.4 },
];

// The wheel that calls the next team: it slows down for a long time, so the
// room has time to guess
export const WHEEL_SECONDS = 4.6;
export const WHEEL_EASE = [0.12, 0.6, 0.08, 1] as const; // a cubic-bezier

// How far along a cubic-bezier is at time t (0 to 1), as a browser works it out
export function cubicBezier([x1, y1, x2, y2]: readonly number[], t: number): number {
  const at = (a: number, b: number, u: number) => 3 * a * u * (1 - u) ** 2 + 3 * b * u ** 2 * (1 - u) + u ** 3;
  let [low, high] = [0, 1];
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (at(x1, x2, mid) < t) low = mid;
    else high = mid;
  }
  return at(y1, y2, low);
}
