/**
 * Pure geometry for dab recognition.
 *
 * This is a direct port of the geometric rules in the original Python project
 * (dabs.py). Points are MediaPipe pose landmarks in camera pixels. All
 * distances are measured in shoulder widths, so the detector works at any
 * distance from the camera. "Left" and "Right" are the person's own sides.
 */
import type { Body, Side, Vec2 } from "../types";

export const NOSE = 0;
export const SHOULDER = { Left: 11, Right: 12 } as const;
export const ELBOW = { Left: 13, Right: 14 } as const;
export const WRIST = { Left: 15, Right: 16 } as const;
export const OTHER_SIDE = { Left: "Right", Right: "Left" } as const;
/** Shoulders, elbows and wrists. All must be clearly visible. */
export const ARM_POINTS = [11, 12, 13, 14, 15, 16] as const;

export const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
export const add = (a: Vec2, b: Vec2): Vec2 => [a[0] + b[0], a[1] + b[1]];
export const scale = (a: Vec2, k: number): Vec2 => [a[0] * k, a[1] * k];
export const dot = (a: Vec2, b: Vec2): number => a[0] * b[0] + a[1] * b[1];
export const norm = (a: Vec2): number => Math.hypot(a[0], a[1]);
export const mean = (a: Vec2, b: Vec2): Vec2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** Angle in degrees at point b, between b→a and b→c. */
export function angleAt(a: Vec2, b: Vec2, c: Vec2): number {
  const u = sub(a, b);
  const v = sub(c, b);
  const lengths = norm(u) * norm(v);
  if (lengths === 0) return 0;
  const cosine = dot(u, v) / lengths;
  return (Math.acos(Math.min(1, Math.max(-1, cosine))) * 180) / Math.PI;
}

/** Shortest distance from point p to the line segment a–b. */
export function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const ab = sub(b, a);
  const t = Math.min(1, Math.max(0, dot(sub(p, a), ab) / Math.max(dot(ab, ab), 1e-9)));
  return norm(sub(p, add(a, scale(ab, t))));
}

function isFinitePoint(point: Vec2 | undefined): point is Vec2 {
  return !!point && Number.isFinite(point[0]) && Number.isFinite(point[1]);
}

/** Measure the shoulders. Null if the arms or shoulders can't be seen clearly. */
export function findBody(points: Vec2[], visibility?: number[] | null): Body | null {
  if (!Array.isArray(points) || points.length < 17) return null;

  if (visibility) {
    for (const index of ARM_POINTS) {
      const value = visibility[index];
      if (!Number.isFinite(value) || value < 0.5) return null;
    }
  }

  const leftShoulder = points[SHOULDER.Left];
  const rightShoulder = points[SHOULDER.Right];
  if (!isFinitePoint(leftShoulder) || !isFinitePoint(rightShoulder)) return null;

  const width = norm(sub(leftShoulder, rightShoulder));
  if (width === 0 || !Number.isFinite(width)) return null;

  const middle = mean(leftShoulder, rightShoulder);
  const left = scale(sub(leftShoulder, rightShoulder), 1 / width);
  let up: Vec2 = [left[1], -left[0]];

  const noseSeen = !visibility || visibility[NOSE] >= 0.3;
  if (noseSeen && isFinitePoint(points[NOSE])) {
    if (dot(sub(points[NOSE], middle), up) < 0) up = scale(up, -1);
  } else if (up[1] > 0) {
    up = scale(up, -1);
  }

  return { middle, width, left, up };
}

/**
 * Return the straight arm's side if this is a dab, otherwise null.
 *
 * A dab is one arm straight and raised diagonally outward, with the other arm
 * folded across the face.
 */
export function dabPose(points: Vec2[], visibility?: number[] | null): Side | null {
  const body = findBody(points, visibility);
  if (body === null) return null;

  const noseSeen = !visibility || visibility[NOSE] >= 0.3;
  const head: Vec2 =
    noseSeen && isFinitePoint(points[NOSE])
      ? points[NOSE]
      : add(body.middle, scale(body.up, 0.55 * body.width));

  for (const side of ["Left", "Right"] as const) {
    const outward = side === "Left" ? body.left : scale(body.left, -1);
    const shoulder = points[SHOULDER[side]];
    const elbow = points[ELBOW[side]];
    const wrist = points[WRIST[side]];
    if (!isFinitePoint(shoulder) || !isFinitePoint(elbow) || !isFinitePoint(wrist)) continue;

    const reach = sub(wrist, shoulder);
    const raised =
      (Math.atan2(dot(reach, body.up), dot(reach, outward)) * 180) / Math.PI;
    const armStraight =
      angleAt(shoulder, elbow, wrist) >= 140 &&
      norm(reach) >= 0.9 * body.width &&
      raised >= 5 &&
      raised <= 85;

    const bent = OTHER_SIDE[side];
    const bentShoulder = points[SHOULDER[bent]];
    const bentElbow = points[ELBOW[bent]];
    const bentWrist = points[WRIST[bent]];
    if (!isFinitePoint(bentShoulder) || !isFinitePoint(bentElbow) || !isFinitePoint(bentWrist)) {
      continue;
    }

    const armFolded =
      angleAt(bentShoulder, bentElbow, bentWrist) <= 100 &&
      dot(sub(bentElbow, body.middle), body.up) >= -0.25 * body.width &&
      dot(sub(bentWrist, body.middle), body.up) >= 0 &&
      dot(sub(bentWrist, body.middle), outward) >= -0.25 * body.width &&
      distanceToSegment(head, bentElbow, bentWrist) <= 0.6 * body.width;

    if (armStraight && armFolded) return side;
  }

  return null;
}
