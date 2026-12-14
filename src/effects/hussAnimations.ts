/**
 * HUSS pop animations, ported from make_pop/draw_pop in the original app.
 *
 * Each HUSS gets its own colour, tilt and size, pops in 60% too big, floats
 * up and fades over one second. New pops are placed away from the ones
 * already floating.
 */
import type { DabEvent } from "../types";

export const POP_LIFE = 1.0;
export const HUSS_FONT_SIZE = 44;
export const HUSS_COLORS = ["#FFC83C", "#41FFB9", "#FF786E", "#D2A0FF", "#5AC8FF"] as const;

/** RGB versions of the original OpenCV BGR palette. */
export const MINT = "#41FFB9";
export const VIOLET = "#D2A0FF";
export const GOLD = "#FFC83C";
export const CORAL = "#FF786E";
export const SKY = "#5AC8FF";

export type Rng = () => number;

export interface HussPop {
  id: number;
  x: number;
  y: number;
  angle: number;
  size: number;
  color: string;
  born: number;
}

let nextId = 1;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** A new HUSS near the hand (or upper middle), away from HUSSes already showing. */
export function makePop(
  count: number,
  hand: [number, number] | null,
  width: number,
  height: number,
  now: number,
  others: readonly HussPop[] = [],
  rng: Rng = Math.random,
): HussPop {
  const anchor: [number, number] = hand
    ? [hand[0], hand[1]]
    : [rng() * 0.4 * width + 0.3 * width, rng() * 0.25 * height + 0.3 * height];

  // Existing HUSSes keep floating up, so account for their current position.
  const taken = others.map(
    (pop): [number, number] => [pop.x, pop.y - 50 * (now - pop.born)],
  );

  // Text is wide, so side-by-side gaps count for less.
  const spaceAround = (spot: [number, number]): number => {
    let closest = 1e9;
    for (const [x, y] of taken) {
      closest = Math.min(closest, Math.hypot((spot[0] - x) / 2.5, spot[1] - y));
    }
    return closest;
  };

  let best: [number, number] = [anchor[0], anchor[1]];
  let bestSpace = -1;
  for (let i = 0; i < 20; i += 1) {
    const spot: [number, number] = [
      clamp(anchor[0] + rng() * 480 - 240, 0.15 * width, 0.85 * width),
      clamp(anchor[1] - 20 + rng() * 260 - 130, 0.18 * height, 0.85 * height),
    ];
    const space = spaceAround(spot);
    if (space > bestSpace) {
      best = spot;
      bestSpace = space;
    }
  }

  return {
    id: nextId++,
    x: best[0],
    y: best[1],
    angle: rng() * 36 - 18,
    size: rng() * 0.8 + 1.8,
    color: HUSS_COLORS[((count % HUSS_COLORS.length) + HUSS_COLORS.length) % HUSS_COLORS.length],
    born: now,
  };
}

export interface HussVisual {
  /** Pop-in multiplier: 1.6 at birth, 1 after 0.12 s. */
  scale: number;
  opacity: number;
  /** How far the word has floated up, in pixels. */
  rise: number;
  /** Rendered font size in pixels. */
  fontSize: number;
}

/** Current visual state, or null once the one-second life is over. */
export function hussVisual(pop: HussPop, now: number): HussVisual | null {
  const age = now - pop.born;
  if (age >= POP_LIFE) return null;
  const safeAge = Math.max(0, age);
  const scale = 1 + 0.6 * Math.max(0, 1 - safeAge / 0.12);
  return {
    scale,
    opacity: Math.min(1, (POP_LIFE - safeAge) / 0.4),
    rise: 50 * safeAge,
    fontSize: pop.size * HUSS_FONT_SIZE * scale,
  };
}

/** Stable event description shared by the HUD and the sound layer. */
export function describeEvent(event: Pick<DabEvent, "kind" | "side" | "speed">): string {
  const what = event.kind === "half" ? "SWIPE" : "ARM";
  return `${event.side.toUpperCase()} ${what} / ${event.speed.toFixed(1)} SHOULDERS/S`;
}
