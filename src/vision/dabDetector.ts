/**
 * Temporal dab / half-dab detector.
 *
 * Direct port of DabDetector in the original dabs.py. Feed it one frame at a
 * time; it returns at most one DabEvent per frame. Wrist movement is measured
 * relative to the shoulders, so walking or leaning doesn't count as fast.
 */
import type { DabEvent, Sample, Side, SweepInfo, Vec2 } from "../types";
import { dabPose, dot, findBody, scale, sub, WRIST } from "./geometry";

type Pair = [number, number];
type WristVelocity = [Vec2, Vec2];

/**
 * How fast value(sample) changes, measured across two frames to smooth out
 * jitter. Mirrors dabs.py speeds().
 */
export function wristSpeeds(samples: Sample[]): WristVelocity[] {
  const result: WristVelocity[] = [];
  for (let i = 1; i < samples.length; i += 1) {
    const a = samples[Math.max(0, i - 2)];
    const b = samples[i];
    if (b.time > a.time) {
      const elapsed = b.time - a.time;
      result.push([
        [(b.wrists[0][0] - a.wrists[0][0]) / elapsed, (b.wrists[0][1] - a.wrists[0][1]) / elapsed],
        [(b.wrists[1][0] - a.wrists[1][0]) / elapsed, (b.wrists[1][1] - a.wrists[1][1]) / elapsed],
      ]);
    }
  }
  return result;
}

export function sidewaysSpeeds(samples: Sample[]): Pair[] {
  const result: Pair[] = [];
  for (let i = 1; i < samples.length; i += 1) {
    const a = samples[Math.max(0, i - 2)];
    const b = samples[i];
    if (b.time > a.time) {
      const elapsed = b.time - a.time;
      result.push([
        (b.sideways[0] - a.sideways[0]) / elapsed,
        (b.sideways[1] - a.sideways[1]) / elapsed,
      ]);
    }
  }
  return result;
}

export class DabDetector {
  // Tuning constants copied from the Python implementation.
  readonly historySeconds = 0.45; // wrist movement remembered for the speed checks
  readonly confirmFrames = 2; // frames in a row the dab pose must be seen
  readonly releaseSeconds = 0.25; // time out of the dab pose before the next dab can count
  readonly maxGap = 0.25; // a longer gap in tracking forgets the old movement
  readonly sweepSeconds = 0.35; // a half-dab sweep must happen within this time
  readonly swipeTravel = 0.35; // how far each wrist must move sideways (shoulder widths)
  readonly halfDelay = 0.12; // wait this long in case the sweep turns into a full dab
  readonly halfCooldown = 0.3; // gap after any event before a half dab can count
  readonly afterDab = 0.6; // ignore sweeps this soon after a dab (arms dropping back)

  minSpeed: number;
  halfMinSpeed: number;

  history: Sample[] = [];
  /** Current wrist speed, for the on-screen meter. */
  speed = 0;
  /** Straight arm of the dab pose in this frame. */
  poseSide: Side | null = null;
  poseFrames = 0;
  /** Stays true until the user leaves the dab pose. */
  dabCounted = false;
  lastDabSeen = -1e9;
  lastEvent = -1e9;
  /** A half dab waiting for halfDelay to pass. */
  waitingHalf: DabEvent | null = null;
  /** Side of a sweep already counted, until the wrists stop. */
  sweepCounted: Side | null = null;
  /** Sweeps only use movement after this time. */
  sweepStart = -1e9;
  /** Debug readout for the half-dab thresholds. */
  sweepInfo: SweepInfo | null = null;

  constructor(minSpeed = 3.0, halfMinSpeed = 2.0) {
    this.minSpeed = minSpeed;
    this.halfMinSpeed = halfMinSpeed;
  }

  update(points: Vec2[] | null, visibility: number[] | null, now: number): DabEvent | null {
    const body = points === null ? null : findBody(points, visibility);

    if (body === null) {
      this.history = [];
      this.speed = 0;
      this.poseSide = null;
      this.poseFrames = 0;
      this.sweepInfo = null;
      if (now - this.lastDabSeen > this.releaseSeconds) this.dabCounted = false;
      return this.releaseHalf(now);
    }

    this.remember(points as Vec2[], body, now);
    const recent = wristSpeeds(this.history.slice(-3));
    this.speed = recent.length
      ? Math.max(Math.hypot(...recent[recent.length - 1][0]), Math.hypot(...recent[recent.length - 1][1]))
      : 0;
    if (this.sweepCounted && recent.length) this.checkSweepFinished(now);

    const side = dabPose(points as Vec2[], visibility);
    this.poseFrames = side !== null && side === this.poseSide ? this.poseFrames + 1 : side !== null ? 1 : 0;
    this.poseSide = side;
    if (side !== null) {
      this.lastDabSeen = now;
    } else if (now - this.lastDabSeen > this.releaseSeconds) {
      this.dabCounted = false;
    }

    if (side !== null && !this.dabCounted && this.poseFrames >= this.confirmFrames) {
      return this.countDab(side, now);
    }

    const sweep = this.findSweep(now);
    if (
      sweep !== null &&
      side === null &&
      !this.dabCounted &&
      this.waitingHalf === null &&
      now - this.lastEvent >= this.halfCooldown
    ) {
      this.waitingHalf = { kind: "half", side: sweep[0], speed: sweep[1], time: now };
      this.sweepCounted = sweep[0];
      this.lastEvent = now;
    }
    return this.releaseHalf(now);
  }

  private remember(points: Vec2[], body: ReturnType<typeof findBody> & object, now: number): void {
    const relative = (index: number): Vec2 =>
      scale(sub(points[index], body.middle), 1 / body.width);
    const wrists: [Vec2, Vec2] = [relative(WRIST.Left), relative(WRIST.Right)];
    const sideways: Pair = [dot(wrists[0], body.left), dot(wrists[1], body.left)];

    if (this.history.length && now - this.history[this.history.length - 1].time > this.maxGap) {
      this.history = [];
    }
    this.history.push({ time: now, wrists, sideways });
    this.history = this.history.filter((sample) => now - sample.time <= this.historySeconds);
  }

  private countDab(side: Side, now: number): DabEvent {
    this.dabCounted = true;
    this.waitingHalf = null; // that sweep was part of this dab
    this.sweepCounted = null;
    this.sweepStart = now;
    this.lastEvent = now;

    let peak = 0;
    for (const velocity of wristSpeeds(this.history)) {
      peak = Math.max(peak, Math.hypot(...velocity[0]), Math.hypot(...velocity[1]));
    }
    return { kind: peak >= this.minSpeed ? "dab" : "slow", side, speed: peak, time: now };
  }

  /** Return [side, speed] if both wrists just swept fast toward the same side. */
  private findSweep(now: number): [Side, number] | null {
    this.sweepInfo = null;
    const start = Math.max(this.sweepStart, this.lastDabSeen + this.afterDab);
    const samples = this.history.filter(
      (sample) => now - sample.time <= this.sweepSeconds && sample.time >= start,
    );
    if (samples.length < 3) return null;

    let found: [Side, number] | null = null;
    for (const [side, sign] of [
      ["Left", 1],
      ["Right", -1],
    ] as const) {
      const position: Pair[] = samples.map((sample) => [
        sample.sideways[0] * sign,
        sample.sideways[1] * sign,
      ]);
      const furthestBack: Pair = [0, 0];
      for (let wrist = 0; wrist < 2; wrist += 1) {
        for (let i = 1; i < position.length; i += 1) {
          if (position[i][wrist] < position[furthestBack[wrist]][wrist]) furthestBack[wrist] = i;
        }
      }
      const last = position.length - 1;
      const distance = Math.min(
        position[last][0] - position[furthestBack[0]][0],
        position[last][1] - position[furthestBack[1]][1],
      );

      const moving = sidewaysSpeeds(samples.slice(Math.min(...furthestBack))).map(
        (velocity): Pair => [velocity[0] * sign, velocity[1] * sign],
      );
      const speed = moving.length
        ? Math.min(
            Math.max(...moving.map((velocity) => velocity[0])),
            Math.max(...moving.map((velocity) => velocity[1])),
          )
        : 0;

      if (this.sweepInfo === null || distance > this.sweepInfo.distance) {
        this.sweepInfo = { side, distance, speed };
      }
      if (distance >= this.swipeTravel && speed >= this.halfMinSpeed && side !== this.sweepCounted) {
        found = [side, speed];
      }
    }
    return found;
  }

  private checkSweepFinished(now: number): void {
    const sign = this.sweepCounted === "Left" ? 1 : -1;
    const recent = sidewaysSpeeds(this.history.slice(-3));
    if (!recent.length) return;
    const velocity = recent[recent.length - 1];
    if (Math.max(velocity[0] * sign, velocity[1] * sign) < 0.5 * this.halfMinSpeed) {
      this.sweepCounted = null;
      this.sweepStart = now;
    }
  }

  private releaseHalf(now: number): DabEvent | null {
    if (this.waitingHalf && now - this.waitingHalf.time >= this.halfDelay) {
      const event = this.waitingHalf;
      this.waitingHalf = null;
      event.time = now;
      return event;
    }
    return null;
  }

  /** Clear gesture state without changing the configured thresholds. */
  reset(): void {
    this.history = [];
    this.speed = 0;
    this.poseSide = null;
    this.poseFrames = 0;
    this.dabCounted = false;
    this.lastDabSeen = -1e9;
    this.lastEvent = -1e9;
    this.waitingHalf = null;
    this.sweepCounted = null;
    this.sweepStart = -1e9;
    this.sweepInfo = null;
  }
}
