import { FRONT, FRONT_EASE, SETTLE, SQUALL, SWAP, TOTAL } from "./timing";

// The moment of the public draw, on the campus of Al Akhawayn in Ifrane: the
// card's number stands in the snow at night, a squall crosses the campus and
// hides it, and behind it is morning, with the problem in its colour.
//
// Everything is a picture (src/assets/ceremony): the scene is laid out once, a
// card only changes its letters, and the browser's compositor moves and fades
// them (Web Animations, transform and opacity only). Firefox lets go of the
// pictures it doesn't show and sends them to the graphics card again when it
// needs them, which is seen as a jolt: so the scene stays on the page between
// two cards, almost transparent, and so do its parts which come later.

const [W, H] = [1760, 1100]; // the world, scaled to cover the screen
const FOOT = 836; // where the letters stand
const PX = 1.7; // px of the letters' pictures for one of theirs
const WIDEST = 437; // px of the widest problem
const PAD = 46; // px of theirs round the ink
const FAINT = 0.004; // not seen, but kept ready
const PATIENCE = 6000; // ms: after that the draw goes on without the picture
const PROBLEMS = [1, 2, 3, 4];

// "name": its address
const byName = (files: Record<string, string>) =>
  Object.fromEntries(Object.entries(files).map(([path, src]) => [path.replace(/^.*\/|\.webp$/g, ""), src]));
const ART = byName(import.meta.glob<string>("@/assets/ceremony/*.webp", { eager: true, query: "?url", import: "default" }));
const NUMBERS = byName(import.meta.glob<string>("@/assets/ceremony/numbers/*.webp", { eager: true, query: "?url", import: "default" }));

const OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
const shift = (x: number, y = 0) => `translate3d(${x}px, ${y}px, 0)`;

export interface Campus {
  // Gets the number of the card just chosen ready
  prepare: (number: number) => void;
  // Plays the card. Resolves once its problem is shown: true, or false if
  // the scene can't show it. `still`: straight to the last picture.
  play: (number: number, problem: number, still: boolean) => Promise<boolean>;
  skip: () => void;
  // Back behind the board
  rest: () => void;
  remove: () => void;
}

export function createCampus(stage: HTMLElement): Campus {
  let removed = false;
  let scene: Scene | null = null;
  let turn = 0;
  let giveUp = () => {}; // when there is nothing to skip yet
  stage.style.opacity = String(FAINT);

  const ready = loadArt().then((art) => {
    if (removed) return;
    scene = build(art);
    stage.replaceChildren(scene.world);
    window.addEventListener("resize", scene.fit);
  });
  ready.catch(() => {}); // said by play

  return {
    prepare: (number) => void scene?.prepare(number).catch(() => {}), // said by play
    play: async (number, problem, still) => {
      const mine = ++turn;
      scene?.reset(); // or the last card's problem would be seen again
      stage.style.opacity = "1";
      try {
        const late = new Promise((_, reject) => {
          giveUp = () => reject(new Error("not ready"));
          setTimeout(giveUp, PATIENCE);
        });
        late.catch(() => {});
        await Promise.race([ready, late]);
        if (mine !== turn || !scene) return false;
        await Promise.race([scene.prepare(number), late]);
        if (mine !== turn) return false;
        await scene.play(problem, still);
        return true;
      } catch {
        return false;
      }
    },
    skip: () => {
      giveUp();
      scene?.skip();
    },
    rest: () => {
      turn++;
      stage.style.opacity = String(FAINT);
      scene?.pause();
    },
    remove: () => {
      removed = true;
      turn++;
      if (scene) window.removeEventListener("resize", scene.fit);
      stage.replaceChildren();
    },
  };
}

const load = async (src: string) => {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
};

const loadArt = async (): Promise<Record<string, HTMLImageElement>> =>
  Object.fromEntries(await Promise.all(Object.entries(ART).map(async ([name, src]) => [name, await load(src)] as const)));

// ─── Laying out ─────────────────────────────────────────────────────────

const lay = (el: HTMLElement, style: Partial<CSSStyleDeclaration>) => Object.assign(el.style, { position: "absolute", maxWidth: "none" }, style);

const div = (parent: Element, style: Partial<CSSStyleDeclaration> = { inset: "0" }) => {
  const el = document.createElement("div");
  lay(el, style);
  parent.appendChild(el);
  return el;
};

const put = (parent: Element, el: HTMLElement, left: number, top: number, width: number, height: number) => {
  lay(el, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  parent.appendChild(el);
  return el;
};

const fill = (parent: Element, picture: HTMLElement) => {
  lay(picture, { inset: "0", width: "100%", height: "100%" });
  parent.appendChild(picture);
};

// ─── The scene ──────────────────────────────────────────────────────────

type Scene = ReturnType<typeof build>;

function build(art: Record<string, HTMLImageElement>) {
  const world = document.createElement("div");
  lay(world, { left: "50%", top: "50%", width: `${W}px`, height: `${H}px`, overflow: "hidden" });

  const played: Animation[] = []; // again from their start at each card
  const animate = (el: Element, keyframes: Keyframe[], from: number, to: number, easing = "linear") => {
    const a = el.animate(keyframes, { delay: from * 1000, duration: (to - from) * 1000, easing, fill: "both" });
    a.pause();
    played.push(a);
    return a;
  };
  const loops: Animation[] = [];
  const loop = (el: Element, keyframes: Keyframe[], seconds: number, easing = "linear") => {
    const a = el.animate(keyframes, { duration: seconds * 1000, iterations: Infinity, easing });
    a.pause();
    loops.push(a);
  };
  const appear = (el: Element, from: number, to: number) => animate(el, [{ opacity: FAINT }, { opacity: 1 }], from, to, "ease-in-out");
  const DAWN = [1.5, 2.25] as const; // behind the cloud

  // The night stays whole underneath: the day, opaque, comes over it
  put(world, art["night-back"], 0, 0, W, H);
  appear(put(world, art["day-back"], 0, 0, W, H), ...DAWN);

  // Storks come out from behind the cedar in the morning, and leave by the top
  for (const [x, y, size, seconds, wait] of [[1770, 300, 1.1, 12, 2.2], [1900, 250, 0.8, 15, 2.5], [1860, 380, 0.65, 14, 2.75]]) {
    const bird = div(world, { left: `${x}px`, top: `${y}px`, width: "120px", height: "80px", overflow: "hidden", scale: `${-size} ${size}` });
    loop(put(bird, art.stork.cloneNode() as HTMLImageElement, 0, 0, 480, 80), [{ transform: shift(0) }, { transform: shift(-480) }], 1.1, "steps(4)");
    animate(bird, [{ translate: "0 0" }, { translate: "-1500px -560px" }], wait, wait + seconds);
  }

  const shadow = put(world, art.shadow, 0, FOOT - 40, 10, 60);

  // The number, then the problem in its place
  const [rises, blows, weakens, over] = SQUALL;
  const letters = () => div(world, { inset: "0", transformOrigin: "50% 74%" });
  const numberPlace = letters();
  animate(numberPlace, [{ opacity: FAINT, transform: shift(0, 16) }, { opacity: 1, transform: shift(0) }], 0, 0.5, OUT);
  const numberBox = div(numberPlace, { inset: "0", transformOrigin: "50% 74%" });
  animate(numberBox, [{ opacity: 1 }, { opacity: 0 }], SWAP - 0.01, SWAP);
  animate(numberBox, [{ rotate: "0deg" }, { rotate: "0.7deg", offset: 0.4 }, { rotate: "0.15deg", offset: 0.65 }, { rotate: "1.1deg" }], rises, SWAP, "steps(14)");
  const problemBox = letters();
  animate(problemBox, [{ opacity: FAINT }, { opacity: 1 }], SWAP - 0.01, SWAP);
  animate(problemBox, [{ rotate: "1deg" }, { rotate: "-0.3deg", offset: 0.5 }, { rotate: "0.1deg", offset: 0.8 }, { rotate: "0deg" }], SWAP, SWAP + 1.5, "steps(18)");

  // All four, the same: nothing is known of the next card. Each with more and
  // more snow, the picture under it taken away once the next one is whole.
  const problems = new Map(PROBLEMS.map((problem) => {
    const box = div(problemBox, { opacity: "0" });
    [null, ...SETTLE].forEach((snow, i) => {
      const shell = div(box);
      const more = SETTLE[i];
      if (more) animate(shell, [{ opacity: 1 }, { opacity: 0 }], more.to, more.to + 0.05);
      const layer = div(shell);
      fill(layer, art[`p${problem}-${i}`]);
      if (snow) appear(layer, snow.from, snow.to);
    });
    return [problem, { box, picture: art[`p${problem}-0`] }] as const;
  }));

  // In front of them, the ground and the cedar
  const front = (night: HTMLImageElement, day: HTMLImageElement, x: number, y: number, height: number) => {
    animate(put(world, night, x, y, W - x, height), [{ opacity: 1 }, { opacity: 0 }], DAWN[1], DAWN[1] + 0.15);
    appear(put(world, day, x, y, W - x, height), ...DAWN);
  };
  front(art["night-near"], art["day-near"], 0, 796, H - 796);
  front(art["night-cedar"], art["day-cedar"], 1324, 0, 980);

  // The snow that falls, which gives way to the gale while the squall blows:
  // pictures of tiles, sliding by one tile for ever
  const during = (low: number, high: number) =>
    [{ opacity: low }, { opacity: high, offset: (blows - rises) / (over - rises) }, { opacity: high, offset: (weakens - rises) / (over - rises) }, { opacity: low }];
  const FALL = { width: 900, height: 820 };
  const lull = div(world);
  animate(lull, during(1, 0.25), rises, over);
  const sideways = div(lull);
  loop(sideways, [{ transform: shift(-FALL.width) }, { transform: shift(0) }], 62);
  loop(put(sideways, art.snowfall, 0, 0, W + FALL.width, H + FALL.height), [{ transform: shift(0, -FALL.height) }, { transform: shift(0) }], 25);

  const GALE = { width: 980, height: 520 };
  const wind = div(world, { left: `${-W * 0.06}px`, top: `${-H * 0.11}px`, width: `${W * 1.12}px`, height: `${H * 1.22}px`, transform: "rotate(5deg)" });
  animate(wind, during(0, 1), rises, over);
  loop(put(wind, art.gale, 0, 0, W * 1.12 + GALE.width, H * 1.22), [{ transform: shift(-GALE.width) }, { transform: shift(0) }], 0.44);

  // Its cloud, behind which everything changes
  const size = H * 1.6;
  const cloud = put(world, art.cloud, W / 2 - size * 0.68, H / 2 - size / 2, size * 1.36, size);
  animate(cloud, [{ transform: shift(-W * 1.06) }, { transform: shift(W * 1.06) }], ...FRONT, `cubic-bezier(${FRONT_EASE.join(", ")})`);
  animate(cloud, [{ opacity: 0 }, { opacity: 1, offset: 0.02 }, { opacity: 1, offset: 0.98 }, { opacity: 0 }], ...FRONT);

  const clock = animate(world, [{ opacity: 1 }, { opacity: 1 }], 0, TOTAL);

  // ── For a screen size ──
  let k = 1; // px of the world for one of the letters'
  const place = (box: HTMLElement, { naturalWidth, naturalHeight }: HTMLImageElement) => {
    const [width, height] = [(naturalWidth / PX) * k, (naturalHeight / PX) * k];
    Object.assign(box.style, { left: `${(W - width) / 2}px`, top: `${FOOT + PAD * k - height}px`, width: `${width}px`, height: `${height}px` });
  };
  let shown: { box: HTMLElement; picture: HTMLImageElement } | null = null;
  const fit = () => {
    const scale = Math.max(window.innerWidth / W, window.innerHeight / H);
    // On a wide screen the world is taller than it: as far as that goes, the
    // letters stay above the words
    const words = Math.min(232, window.innerHeight * 0.32);
    const foot = window.innerHeight / 2 + (FOOT - H / 2) * scale;
    const spare = (H * scale - window.innerHeight) / 2;
    const up = Math.min(spare, Math.max(0, foot - (window.innerHeight - words)));
    world.style.transform = `translate(-50%, calc(-50% - ${up}px)) scale(${scale})`;
    k = Math.min(1.85, (Math.min(W, window.innerWidth / scale) * 0.86) / WIDEST);
    for (const { box, picture } of problems.values()) place(box, picture);
    if (shown) place(shown.box, shown.picture);
    const width = art["p1-0"].naturalWidth / PX - 2 * PAD;
    Object.assign(shadow.style, { left: `${W / 2 - width * k * 0.62}px`, width: `${width * k * 1.24}px` });
  };
  fit();

  // All asked for ahead: a card must not wait for its number
  const numbers = new Map(Object.entries(NUMBERS).map(([number, src]) => [Number(number), Object.assign(new Image(), { src })]));
  let wanted = 0;
  const prepare = async (number: number) => {
    wanted = number;
    let picture = numbers.get(number);
    if (!picture) throw new Error("unknown number");
    try {
      await picture.decode();
    } catch {
      picture = await load(NUMBERS[number]); // the connection may have come back
    }
    if (wanted !== number || shown?.picture === picture) return;
    shown?.box.remove();
    const box = div(numberBox, {});
    fill(box, picture);
    place(box, picture);
    shown = { box, picture };
  };

  // ── Playing ──
  let start: (() => void) | null = null; // what is about to play
  const pause = () => {
    start = null;
    for (const a of [...played, ...loops]) a.pause();
  };
  const reset = () => {
    pause();
    for (const a of played) a.currentTime = 0;
    for (const { box } of problems.values()) box.style.opacity = "0";
  };

  return {
    world,
    fit,
    prepare,
    pause,
    reset,
    play: (problem: number, still: boolean) => {
      const drawn = problems.get(problem);
      if (!drawn) throw new Error("unknown problem");
      reset();
      drawn.box.style.opacity = "1";
      if (still) {
        for (const a of played) a.currentTime = 60000;
        return Promise.resolve();
      }
      return new Promise<void>((resolve) => {
        const now = (start = () => {
          if (start !== now) return;
          start = null;
          const time = document.timeline.currentTime;
          for (const a of played) {
            a.play();
            a.startTime = time;
          }
          for (const a of loops) a.play();
          clock.finished.then(() => resolve(), () => {});
        });
        // Once what it needs is on the graphics card
        requestAnimationFrame(() => requestAnimationFrame(now));
      });
    },
    skip: () => {
      start?.();
      for (const a of played) a.currentTime = Math.max(Number(a.currentTime ?? 0), TOTAL * 1000);
    },
  };
}
