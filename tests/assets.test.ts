import { describe, expect, it } from "vitest";
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(process.cwd(), "public");

describe("bundled assets", () => {
  it("ships the six original HUSS WAV files", () => {
    for (let number = 1; number <= 6; number += 1) {
      const path = resolve(root, `audio/huss${number}.wav`);
      const bytes = readFileSync(path);
      expect(bytes.subarray(0, 4).toString("ascii")).toBe("RIFF");
      expect(bytes.subarray(8, 12).toString("ascii")).toBe("WAVE");
      expect(bytes.byteLength).toBeGreaterThan(10_000);
    }
  });

  it("ships the full MediaPipe pose model and WASM runtime", () => {
    const model = resolve(root, "models/pose_landmarker_full.task");
    expect(statSync(model).size).toBeGreaterThan(5_000_000);
    expect(readFileSync(model).subarray(2, 4).toString("ascii")).toBe("PK");

    const wasm = readFileSync(resolve(root, "wasm/vision_wasm_internal.wasm"));
    expect(wasm.subarray(0, 4).toString("binary")).toBe("\0asm");
    expect(wasm.byteLength).toBeGreaterThan(1_000_000);

    const glue = readFileSync(resolve(root, "wasm/vision_wasm_internal.js"));
    expect(glue.byteLength).toBeGreaterThan(10_000);
  });
});
