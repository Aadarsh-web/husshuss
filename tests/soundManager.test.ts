import { describe, expect, it, vi } from "vitest";
import {
  SoundManager,
  type SoundBackend,
} from "../src/audio/soundManager";
import type { DabEvent } from "../src/types";

class FakeBackend implements SoundBackend {
  played: Array<{ url: string; volume: number }> = [];
  unlocked = false;
  preloaded: string[] = [];
  failNext = false;

  async unlock(): Promise<void> {
    this.unlocked = true;
  }

  async play(url: string, volume: number): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      throw new Error("blocked");
    }
    this.played.push({ url, volume });
  }

  async preload(urls: string[]): Promise<void> {
    this.preloaded = urls;
  }
}

const event = (
  kind: DabEvent["kind"] = "dab",
  time = 1,
  side: DabEvent["side"] = "Left",
): DabEvent => ({ kind, side, speed: 4.2, time });

const sources = ["/s1.wav", "/s2.wav", "/s3.wav"];

describe("SoundManager", () => {
  it("cycles through sounds in order", async () => {
    const backend = new FakeBackend();
    const manager = new SoundManager(sources, backend);
    await manager.playForEvent(event("dab", 1), "a");
    await manager.playForEvent(event("half", 2), "b");
    await manager.playForEvent(event("dab", 3), "c");
    await manager.playForEvent(event("dab", 4), "d");
    expect(backend.played.map((entry) => entry.url)).toEqual([
      "/s1.wav",
      "/s2.wav",
      "/s3.wav",
      "/s1.wav",
    ]);
  });

  it("never plays a sound for a slow dab", async () => {
    const backend = new FakeBackend();
    const manager = new SoundManager(sources, backend);
    expect(await manager.playForEvent(event("slow"), "slow-1")).toBe(false);
    expect(backend.played).toEqual([]);
    // A slow dab must not consume the next sound either.
    await manager.playForEvent(event("dab"), "dab-1");
    expect(backend.played[0].url).toBe("/s1.wav");
  });

  it("deduplicates the same gesture", async () => {
    const backend = new FakeBackend();
    const manager = new SoundManager(sources, backend);
    expect(await manager.playForEvent(event(), "same-event")).toBe(true);
    expect(await manager.playForEvent(event(), "same-event")).toBe(false);
    expect(backend.played).toHaveLength(1);
  });

  it("deduplicates events without an explicit id", async () => {
    const backend = new FakeBackend();
    const manager = new SoundManager(sources, backend);
    const gesture = event("dab", 12.3456);
    await manager.playForEvent(gesture);
    await manager.playForEvent({ ...gesture });
    expect(backend.played).toHaveLength(1);
  });

  it("is silent while muted but keeps the cycle in order", async () => {
    const backend = new FakeBackend();
    const manager = new SoundManager(sources, backend);
    manager.setEnabled(false);
    expect(await manager.playForEvent(event(), "muted")).toBe(false);
    manager.setEnabled(true);
    await manager.playForEvent(event(), "unmuted");
    expect(backend.played[0].url).toBe("/s1.wav");
  });

  it("applies and clamps the volume", async () => {
    const backend = new FakeBackend();
    const manager = new SoundManager(sources, backend);
    manager.setVolume(0.35);
    await manager.playForEvent(event(), "one");
    manager.setVolume(5);
    await manager.playForEvent(event(), "two");
    manager.setVolume(-1);
    await manager.playForEvent(event(), "three");
    expect(backend.played.map((entry) => entry.volume)).toEqual([0.35, 1, 0]);
  });

  it("survives a backend playback failure and still deduplicates", async () => {
    const backend = new FakeBackend();
    const manager = new SoundManager(sources, backend);
    backend.failNext = true;
    expect(await manager.playForEvent(event(), "fails")).toBe(false);
    expect(await manager.playForEvent(event(), "fails")).toBe(false);
    expect(backend.played).toEqual([]);
  });

  it("unlocks audio and preloads the original assets", async () => {
    const backend = new FakeBackend();
    const manager = new SoundManager(sources, backend);
    await manager.unlock();
    manager.preload();
    await vi.waitFor(() => expect(backend.preloaded).toEqual(sources));
    expect(backend.unlocked).toBe(true);
  });

  it("reports the next source for the interface", () => {
    const manager = new SoundManager(sources, new FakeBackend());
    expect(manager.nextSource()).toBe("/s1.wav");
  });
});
