import { describe, expect, it } from "vitest";
import { dabPose } from "../src/vision/geometry";
import { DabDetector } from "../src/vision/dabDetector";
import type { Vec2 } from "../src/types";
import {
  ARMS_DOWN,
  LEFT_DAB,
  SWIPE_LEFT,
  T_POSE,
  mirror,
  motion,
  pose,
  runDetector,
  type TimedPose,
} from "./helpers";

describe("full dab detection", () => {
  it("fires exactly once for a fast dab", () => {
    const events = runDetector(motion(pose(ARMS_DOWN), pose(LEFT_DAB), 0.2));
    expect(events.map((event) => [event.kind, event.side])).toEqual([["dab", "Left"]]);
    expect(events[0].speed).toBeGreaterThan(6);
  });

  it("reports a slow dab as slow", () => {
    const events = runDetector(motion(pose(ARMS_DOWN), pose(LEFT_DAB), 1.5));
    expect(events.map((event) => [event.kind, event.side])).toEqual([["slow", "Left"]]);
    expect(events[0].speed).toBeLessThan(3);
  });

  it("detects a fast right-arm dab", () => {
    const events = runDetector(
      motion(mirror(pose(ARMS_DOWN)), mirror(pose(LEFT_DAB)), 0.25),
    );
    expect(events.map((event) => [event.kind, event.side])).toEqual([["dab", "Right"]]);
  });

  it("does not fire for a fast arm swing that never forms a dab", () => {
    const frames = motion(pose(ARMS_DOWN), pose(T_POSE), 0.15);
    frames.push(
      ...motion(pose(T_POSE), pose({
        13: [820, 200],
        15: [880, 90],
        14: [460, 200],
        16: [400, 90],
      }), 0.15).map((frame) => ({ ...frame, time: frame.time + 1 })),
    );
    expect(runDetector(frames)).toEqual([]);
  });

  it("does not count walking into a held dab as fast", () => {
    const start = pose(LEFT_DAB).map(([x, y]): Vec2 => [x - 500, y]);
    const events = runDetector(motion(start, pose(LEFT_DAB), 0.2));
    expect(events.map((event) => event.kind)).toEqual(["slow"]);
  });

  it("only fires once while the dab pose is held", () => {
    const frames = motion(pose(ARMS_DOWN), pose(LEFT_DAB), 0.2, 30, 3.0);
    expect(runDetector(frames).map((event) => event.kind)).toEqual(["dab"]);
  });

  it("needs a release before another dab can count", () => {
    const detector = new DabDetector();
    const down = pose(ARMS_DOWN);
    const dab = pose(LEFT_DAB);
    const frames: TimedPose[] = [
      ...motion(down, dab, 0.2),
      ...motion(dab, mirror(dab), 0.1).map((frame) => ({ ...frame, time: frame.time + 1.0 })),
      ...motion(mirror(dab), down, 0.2).map((frame) => ({ ...frame, time: frame.time + 2.0 })),
      ...motion(down, dab, 0.2).map((frame) => ({ ...frame, time: frame.time + 3.0 })),
    ];
    const sides = runDetector(frames, detector).map((event) => event.side);
    expect(sides).toEqual(["Left", "Left"]);
  });

  it("forgets movement history when tracking is lost", () => {
    const detector = new DabDetector();
    const visibility = Array(33).fill(1);
    detector.update(pose(ARMS_DOWN), visibility, 0.0);
    detector.update(null, null, 0.1);
    const events: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const event = detector.update(pose(LEFT_DAB), visibility, 0.2 + i / 30);
      if (event) events.push(event.kind);
    }
    expect(events).toEqual(["slow"]);
  });

  it("uses configurable thresholds", () => {
    const frames = motion(pose(ARMS_DOWN), pose(LEFT_DAB), 1.5);
    expect(runDetector(frames, new DabDetector(1.0))[0].kind).toBe("dab");
  });

  it("keeps the pose side and speed available for the HUD", () => {
    const detector = new DabDetector();
    const visibility = Array(33).fill(1);
    const frames = motion(pose(ARMS_DOWN), pose(LEFT_DAB), 0.2, 30, 0.6);
    let peak = 0;
    for (const frame of frames) {
      detector.update(frame.points, visibility, frame.time);
      peak = Math.max(peak, detector.speed);
    }
    expect(detector.poseSide).toBe("Left");
    expect(peak).toBeGreaterThan(0);
  });
});

describe("half dab detection", () => {
  const kinds = (frames: TimedPose[], detector?: DabDetector) =>
    runDetector(frames, detector).map((event) => [event.kind, event.side]);

  it("does not call the swipe pose a full dab", () => {
    expect(dabPose(pose(SWIPE_LEFT))).toBeNull();
  });

  it("detects a fast swipe either way as a half dab", () => {
    expect(kinds(motion(pose(ARMS_DOWN), pose(SWIPE_LEFT), 0.2))).toEqual([
      ["half", "Left"],
    ]);
    expect(
      kinds(motion(mirror(pose(ARMS_DOWN)), mirror(pose(SWIPE_LEFT)), 0.2)),
    ).toEqual([["half", "Right"]]);
  });

  it("ignores a slow swipe", () => {
    expect(kinds(motion(pose(ARMS_DOWN), pose(SWIPE_LEFT), 1.2))).toEqual([]);
  });

  it("detects left, then right, and ignores a relaxed return", () => {
    const left = pose(SWIPE_LEFT);
    const right = mirror(left);
    const down = pose(ARMS_DOWN);
    const frames: TimedPose[] = [
      ...motion(down, left, 0.2),
      ...motion(left, right, 0.25).map((frame) => ({ ...frame, time: frame.time + 1.0 })),
      ...motion(right, down, 0.8).map((frame) => ({ ...frame, time: frame.time + 2.0 })),
    ];
    expect(kinds(frames)).toEqual([
      ["half", "Left"],
      ["half", "Right"],
    ]);
  });

  it("never duplicates a full dab as a half dab", () => {
    const down = pose(ARMS_DOWN);
    const dab = pose(LEFT_DAB);
    for (const seconds of [0.1, 0.2, 0.3]) {
      expect(kinds(motion(down, dab, seconds))).toEqual([["dab", "Left"]]);
    }
  });

  it("does not count a one-arm swipe", () => {
    expect(kinds(motion(pose(ARMS_DOWN), pose(T_POSE), 0.15))).toEqual([]);
    const oneArm = { ...ARMS_DOWN, 13: SWIPE_LEFT[13], 15: SWIPE_LEFT[15] };
    expect(kinds(motion(pose(ARMS_DOWN), pose(oneArm), 0.15))).toEqual([]);
  });

  it("counts a small fast sweep", () => {
    const small = {
      ...ARMS_DOWN,
      13: [790, 410] as Vec2,
      15: [855, 510] as Vec2,
      14: [580, 410] as Vec2,
      16: [625, 510] as Vec2,
    };
    expect(dabPose(pose(small))).toBeNull();
    expect(kinds(motion(pose(ARMS_DOWN), pose(small), 0.15))).toEqual([["half", "Left"]]);
    expect(kinds(motion(pose(ARMS_DOWN), pose(small), 0.8))).toEqual([]);
  });

  it("counts each back-and-forth small sweep", () => {
    const left = {
      ...ARMS_DOWN,
      13: [790, 410] as Vec2,
      15: [855, 510] as Vec2,
      14: [580, 410] as Vec2,
      16: [625, 510] as Vec2,
    };
    const right = Object.fromEntries(
      Object.entries(left).map(([key, [x, y]]) => [key, [x - 160, y] as Vec2]),
    );
    const a = pose(left);
    const b = pose(right);
    const frames: TimedPose[] = [];
    let start = 0;
    for (const [src, dst] of [
      [pose(ARMS_DOWN), a],
      [a, b],
      [b, a],
      [a, b],
    ] as Array<[Vec2[], Vec2[]]>) {
      for (const frame of motion(src, dst, 0.15, 30, 0.2)) {
        frames.push({ ...frame, time: start + frame.time });
      }
      start = frames[frames.length - 1].time + 1 / 30;
    }
    expect(kinds(frames)).toEqual([
      ["half", "Left"],
      ["half", "Right"],
      ["half", "Left"],
      ["half", "Right"],
    ]);
  });

  it("does not count dropping the arms fast after a dab", () => {
    const down = pose(ARMS_DOWN);
    const dab = pose(LEFT_DAB);
    const frames: TimedPose[] = [
      ...motion(down, dab, 0.2),
      ...motion(dab, down, 0.12, 30, 1.0).map((frame) => ({ ...frame, time: frame.time + 1.0 })),
    ];
    expect(kinds(frames)).toEqual([["dab", "Left"]]);
  });

  it("ignores tiny jitter", () => {
    const jitter = Object.fromEntries(
      Object.entries(ARMS_DOWN).map(([key, [x, y]]) => [key, [x + 25, y] as Vec2]),
    );
    expect(kinds(motion(pose(ARMS_DOWN), pose(jitter), 0.05))).toEqual([]);
  });

  it("does not count moving the whole body sideways", () => {
    const start = pose(ARMS_DOWN).map(([x, y]): Vec2 => [x - 400, y]);
    expect(kinds(motion(start, pose(ARMS_DOWN), 0.15))).toEqual([]);
  });

  it("only fires once while a swipe is held", () => {
    const frames = motion(pose(ARMS_DOWN), pose(SWIPE_LEFT), 0.2, 30, 2.0);
    expect(kinds(frames)).toEqual([["half", "Left"]]);
  });

  it("exposes sweep debug information", () => {
    const detector = new DabDetector();
    const frames = motion(pose(ARMS_DOWN), pose(SWIPE_LEFT), 0.2, 30, 0.6);
    let distance = 0;
    for (const frame of frames) {
      detector.update(frame.points, Array(33).fill(1), frame.time);
      distance = Math.max(distance, detector.sweepInfo?.distance ?? 0);
    }
    expect(detector.sweepInfo).not.toBeNull();
    expect(distance).toBeGreaterThan(0);
  });
});
