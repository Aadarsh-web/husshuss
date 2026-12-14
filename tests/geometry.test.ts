import { describe, expect, it } from "vitest";
import { angleAt, dabPose, distanceToSegment, findBody } from "../src/vision/geometry";
import {
  ARMS_DOWN,
  ARMS_UP,
  LEFT_DAB,
  T_POSE,
  mirror,
  pose,
} from "./helpers";

describe("geometry", () => {
  it("computes the angle at a joint", () => {
    expect(angleAt([1, 0], [0, 0], [2, 0])).toBeCloseTo(0, 6);
    expect(angleAt([0, 0], [1, 0], [1, 1])).toBeCloseTo(90, 6);
    expect(angleAt([0, 0], [1, 0], [2, 0])).toBeCloseTo(180, 6);
    // Degenerate input is defined as 0, as in the Python implementation.
    expect(angleAt([1, 1], [1, 1], [1, 1])).toBe(0);
  });

  it("computes distance to a segment, clamped at the endpoints", () => {
    expect(distanceToSegment([0, 2], [0, 0], [10, 0])).toBeCloseTo(2, 6);
    expect(distanceToSegment([-5, 0], [0, 0], [10, 0])).toBeCloseTo(5, 6);
    expect(distanceToSegment([15, 0], [0, 0], [10, 0])).toBeCloseTo(5, 6);
  });

  it("measures shoulder width and orientation", () => {
    const body = findBody(pose(ARMS_DOWN));
    expect(body).not.toBeNull();
    expect(body!.width).toBeCloseTo(200, 6);
    expect(body!.middle[0]).toBeCloseTo(640, 6);
    expect(body!.middle[1]).toBeCloseTo(300, 6);
    expect(body!.left[0]).toBeCloseTo(1, 6);
    // The nose points down the body's up direction.
    expect(body!.up[1]).toBeLessThan(0);
  });
});

describe("dab pose", () => {
  it("recognises a dab for either arm", () => {
    expect(dabPose(pose(LEFT_DAB))).toBe("Left");
    expect(dabPose(mirror(pose(LEFT_DAB)))).toBe("Right");
  });

  it("rejects arms down, T pose and arms up", () => {
    expect(dabPose(pose(ARMS_DOWN))).toBeNull();
    expect(dabPose(pose(T_POSE))).toBeNull();
    expect(dabPose(pose(ARMS_UP))).toBeNull();
  });

  it("survives scale, translation and a small tilt", () => {
    const resized = pose(LEFT_DAB).map(([x, y]): [number, number] => [x * 0.4 + 300, y * 0.4 + 50]);
    expect(dabPose(resized)).toBe("Left");

    const angle = (12 * Math.PI) / 180;
    const rotated = pose(LEFT_DAB).map(([x, y]): [number, number] => {
      const px = x - 640;
      const py = y;
      return [
        px * Math.cos(angle) - py * Math.sin(angle) + 640,
        px * Math.sin(angle) + py * Math.cos(angle),
      ];
    });
    expect(dabPose(rotated)).toBe("Left");
  });

  it("requires the straight arm to be straight and raised", () => {
    expect(dabPose(pose({ ...LEFT_DAB, 15: [860, 330] }))).toBeNull();
    expect(dabPose(pose({ ...LEFT_DAB, 13: [860, 360], 15: [980, 420] }))).toBeNull();
  });

  it("requires the folded arm to cover the face", () => {
    expect(dabPose(pose({ ...LEFT_DAB, 14: [420, 260], 16: [380, 140] }))).toBeNull();
  });

  it("rejects the pose when an arm landmark is hidden", () => {
    const visibility = Array(33).fill(1);
    visibility[16] = 0.1;
    expect(dabPose(pose(LEFT_DAB), visibility)).toBeNull();
  });

  it("still recognises a dab when the face is buried and the nose is hidden", () => {
    const visibility = Array(33).fill(1);
    visibility[0] = 0.05;
    expect(dabPose(pose(LEFT_DAB), visibility)).toBe("Left");
  });

  it("handles missing landmarks without throwing", () => {
    expect(findBody([], undefined)).toBeNull();
    expect(dabPose([], undefined)).toBeNull();
    const broken = pose(LEFT_DAB);
    broken[11] = [Number.NaN, Number.NaN];
    expect(findBody(broken, undefined)).toBeNull();
  });

  it("does not mistake a zero-width body for a dab", () => {
    const points = pose(LEFT_DAB);
    points[12] = points[11];
    expect(findBody(points, undefined)).toBeNull();
  });
});
