/** Landmark fixtures ported from the original tests/test_dabs.py. */
import type { DabEvent, Sample, Vec2 } from "../src/types";
import { DabDetector } from "../src/vision/dabDetector";

export const BASE: Record<number, Vec2> = {
  0: [640, 190],
  11: [740, 300],
  12: [540, 300],
  23: [720, 600],
  24: [560, 600],
};

export const ARMS_DOWN: Record<number, Vec2> = {
  13: [750, 420],
  15: [755, 530],
  14: [530, 420],
  16: [525, 530],
};

/** Left arm straight, up and out; right arm folded across the face. */
export const LEFT_DAB: Record<number, Vec2> = {
  13: [860, 220],
  15: [980, 140],
  14: [470, 230],
  16: [660, 150],
};

export const T_POSE: Record<number, Vec2> = {
  13: [860, 300],
  15: [980, 300],
  14: [420, 300],
  16: [300, 300],
};

/** Both arms swung toward the person's left, right arm across the chest. */
export const SWIPE_LEFT: Record<number, Vec2> = {
  13: [860, 260],
  15: [980, 220],
  14: [600, 380],
  16: [820, 330],
};

export const ARMS_UP: Record<number, Vec2> = {
  13: [820, 200],
  15: [880, 90],
  14: [460, 200],
  16: [400, 90],
};

export function pose(arms: Record<number, Vec2>): Vec2[] {
  const points: Vec2[] = Array.from({ length: 33 }, () => [0, 0]);
  for (const [index, xy] of Object.entries({ ...BASE, ...arms })) {
    points[Number(index)] = [xy[0], xy[1]];
  }
  const hands: Array<[number, number, number[]]> = [
    [13, 15, [17, 19, 21]],
    [14, 16, [18, 20, 22]],
  ];
  for (const [elbow, wrist, fingers] of hands) {
    const dx = points[wrist][0] - points[elbow][0];
    const dy = points[wrist][1] - points[elbow][1];
    const length = Math.hypot(dx, dy) || 1;
    const along: Vec2 = [dx / length, dy / length];
    const across: Vec2 = [-along[1], along[0]];
    for (let i = 0; i < fingers.length; i += 1) {
      const offset = [-12, 0, 14][i];
      points[fingers[i]] = [
        points[wrist][0] + 38 * along[0] + offset * across[0],
        points[wrist][1] + 38 * along[1] + offset * across[1],
      ];
    }
  }
  return points;
}

/** The same pose done with the other arm. */
export function mirror(points: Vec2[]): Vec2[] {
  const flipped: Vec2[] = points.map(([x, y]) => [1280 - x, y]);
  for (const [a, b] of [
    [11, 12],
    [13, 14],
    [15, 16],
    [17, 18],
    [19, 20],
    [21, 22],
    [23, 24],
  ]) {
    const temp = flipped[a];
    flipped[a] = flipped[b];
    flipped[b] = temp;
  }
  return flipped;
}

export interface TimedPose {
  time: number;
  points: Vec2[];
}

/** Linear move from start to end, then hold. */
export function motion(
  start: Vec2[],
  end: Vec2[],
  seconds: number,
  fps = 30,
  hold = 0.5,
): TimedPose[] {
  const steps = Math.max(1, Math.round(seconds * fps));
  const frames: TimedPose[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / fps;
    const amount = i / steps;
    frames.push({
      time: t,
      points: start.map((point, index): Vec2 => [
        point[0] + (end[index][0] - point[0]) * amount,
        point[1] + (end[index][1] - point[1]) * amount,
      ]),
    });
  }
  for (let i = 1; i < Math.round(hold * fps); i += 1) {
    frames.push({
      time: (steps + i) / fps,
      points: end.map((point): Vec2 => [point[0], point[1]]),
    });
  }
  return frames;
}

export function runDetector(
  frames: TimedPose[],
  detector: DabDetector = new DabDetector(),
  visibility?: number[],
): DabEvent[] {
  const vis = visibility ?? Array(33).fill(1);
  const events: DabEvent[] = [];
  for (const frame of frames) {
    const event = detector.update(frame.points, vis, frame.time);
    if (event) events.push(event);
  }
  return events;
}

export function sample(time: number, wrists: [Vec2, Vec2], sideways: [number, number]): Sample {
  return { time, wrists, sideways };
}
