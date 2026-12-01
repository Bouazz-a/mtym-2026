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
