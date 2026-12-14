import { describe, expect, it } from "vitest";
import {
  POP_LIFE,
  hussVisual,
  makePop,
  type HussPop,
} from "../src/effects/hussAnimations";

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

describe("HUSS pop placement", () => {
  it("gives consecutive HUSSes different colours", () => {
    const pops: HussPop[] = [];
    const rng = seeded(1);
    for (let i = 0; i < 4; i += 1) {
      pops.push(makePop(i, [900, 250], 1280, 720, i * 0.1, pops, rng));
    }
    const colors = pops.map((pop) => pop.color);
    for (let i = 1; i < colors.length; i += 1) {
      expect(colors[i]).not.toBe(colors[i - 1]);
    }
  });

  it("randomises tilt and size and avoids overlapping existing HUSSes", () => {
    const pops: HussPop[] = [];
    const rng = seeded(7);
    for (let i = 0; i < 4; i += 1) {
      pops.push(makePop(i, [900, 250], 1280, 720, i * 0.1, pops, rng));
    }
    expect(new Set(pops.map((pop) => pop.angle)).size).toBe(4);
    expect(new Set(pops.map((pop) => pop.size)).size).toBe(4);
    for (let a = 0; a < pops.length; a += 1) {
      for (let b = a + 1; b < pops.length; b += 1) {
        const distance = Math.hypot(pops[a].x - pops[b].x, pops[a].y - pops[b].y);
        expect(distance).toBeGreaterThan(60);
      }
    }
  });

  it("keeps a HUSS on screen when the hand is at the edge", () => {
    const rng = seeded(3);
    for (const hand of [
      [0, 0],
      [1280, 720],
      [-500, 300],
    ] as Array<[number, number]>) {
      const pop = makePop(0, hand, 1280, 720, 0, [], rng);
      expect(pop.x).toBeGreaterThanOrEqual(0.15 * 1280);
      expect(pop.x).toBeLessThanOrEqual(0.85 * 1280);
      expect(pop.y).toBeGreaterThanOrEqual(0.18 * 720);
      expect(pop.y).toBeLessThanOrEqual(0.85 * 720);
    }
  });

  it("falls back to the upper middle when no hand is known", () => {
    const pop = makePop(0, null, 1000, 800, 0, [], seeded(2));
    expect(pop.x).toBeGreaterThanOrEqual(0.15 * 1000);
    expect(pop.y).toBeGreaterThanOrEqual(0.18 * 800);
  });
});

describe("HUSS animation life", () => {
  it("pops in large, floats up and fades over about one second", () => {
    const pop = makePop(0, [640, 300], 1280, 720, 10, [], seeded(4));
    const birth = hussVisual(pop, 10)!;
    expect(birth.scale).toBeCloseTo(1.6, 6);
    expect(birth.opacity).toBe(1);

    const late = hussVisual(pop, 10 + POP_LIFE * 0.8)!;
    expect(late.rise).toBeGreaterThan(birth.rise);
    expect(late.opacity).toBeLessThan(1);
  });

  it("expires after one second", () => {
    const pop = makePop(0, [640, 300], 1280, 720, 0, [], seeded(5));
    expect(hussVisual(pop, POP_LIFE - 0.001)).not.toBeNull();
    expect(hussVisual(pop, POP_LIFE)).toBeNull();
    expect(hussVisual(pop, POP_LIFE + 2)).toBeNull();
  });
});
