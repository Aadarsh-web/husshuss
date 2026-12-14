/** HUSS sound playback: original WAV files, one per successful gesture. */
import type { DabEvent, DabEventKind, Side } from "../types";

const BASE_URL = import.meta.env.BASE_URL.endsWith("/")
  ? import.meta.env.BASE_URL
  : `${import.meta.env.BASE_URL}/`;

export const HUSS_SOUND_URLS = [1, 2, 3, 4, 5, 6].map(
  (number) => `${BASE_URL}audio/huss${number}.wav`,
);

export interface SoundBackend {
  unlock(): Promise<void>;
  play(url: string, volume: number): Promise<void>;
  preload?(urls: string[]): Promise<void>;
}

type AudioContextConstructor = new (options?: AudioContextOptions) => AudioContext;

function audioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === "undefined") return null;
  const candidate = window as Window & { webkitAudioContext?: AudioContextConstructor };
  return window.AudioContext ?? candidate.webkitAudioContext ?? null;
}

/** Web Audio backend. AudioContext is created/resumed during a user gesture. */
export class WebAudioBackend implements SoundBackend {
  private context: AudioContext | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private loading = new Map<string, Promise<AudioBuffer>>();

  private ensureContext(): AudioContext {
    if (this.context) return this.context;
    const Constructor = audioContextConstructor();
    if (!Constructor) throw new Error("Web Audio is not supported in this browser.");
    this.context = new Constructor();
    return this.context;
  }

  async unlock(): Promise<void> {
    const context = this.ensureContext();
    if (context.state !== "running") await context.resume();
  }

  private async load(url: string): Promise<AudioBuffer> {
    const cached = this.buffers.get(url);
    if (cached) return cached;
    const pending = this.loading.get(url);
    if (pending) return pending;

    const promise = (async () => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Could not load ${url}`);
      const bytes = await response.arrayBuffer();
      const context = this.ensureContext();
      const buffer = await context.decodeAudioData(bytes);
      this.buffers.set(url, buffer);
      this.loading.delete(url);
      return buffer;
    })();
    this.loading.set(url, promise);
    try {
      return await promise;
    } catch (error) {
      this.loading.delete(url);
      throw error;
    }
  }

  async preload(urls: string[]): Promise<void> {
    await Promise.allSettled(urls.map((url) => this.load(url)));
  }

  async play(url: string, volume: number): Promise<void> {
    const context = this.ensureContext();
    if (context.state !== "running") await context.resume();
    const buffer = await this.load(url);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const gain = context.createGain();
    gain.gain.value = volume;
    source.connect(gain);
    gain.connect(context.destination);
    source.start();
  }
}

type SoundEvent = Pick<DabEvent, "kind" | "side" | "speed" | "time"> | {
  kind: DabEventKind;
  side: Side;
  speed: number;
  time: number;
};

/**
 * Owns mute/volume, the round-robin sound index and event deduplication.
 * A gesture can only ever consume one sound, and slow dabs are silent.
 */
export class SoundManager {
  private enabled = true;
  private volume = 0.8;
  private index = 0;
  private playedIds = new Set<string>();
  private static readonly REMEMBERED_EVENTS = 64;

  constructor(
    private readonly sources: string[] = HUSS_SOUND_URLS,
    private readonly backend: SoundBackend = new WebAudioBackend(),
  ) {}

  async unlock(): Promise<void> {
    try {
      await this.backend.unlock();
    } catch {
      // The browser may still allow audio later; playback fails silently.
    }
  }

  preload(): void {
    if (!this.sources.length || !this.backend.preload) return;
    void this.backend.preload(this.sources).catch(() => undefined);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, Number.isFinite(volume) ? volume : 0.8));
  }

  getVolume(): number {
    return this.volume;
  }

  /** Exposed for the data readout in the controls. */
  nextSource(): string | null {
    if (!this.sources.length) return null;
    return this.sources[this.index % this.sources.length];
  }

  async playForEvent(event: SoundEvent, eventId?: string): Promise<boolean> {
    if (!this.enabled || event.kind === "slow" || this.sources.length === 0) return false;

    const id = eventId ?? `${event.kind}|${event.side}|${event.time.toFixed(6)}`;
    if (this.playedIds.has(id)) return false;
    this.remember(id);

    const url = this.sources[this.index % this.sources.length];
    this.index = (this.index + 1) % this.sources.length;

    try {
      await this.backend.play(url, this.volume);
      return true;
    } catch {
      return false;
    }
  }

  private remember(id: string): void {
    this.playedIds.add(id);
    while (this.playedIds.size > SoundManager.REMEMBERED_EVENTS) {
      const oldest = this.playedIds.values().next().value;
      if (oldest === undefined) break;
      this.playedIds.delete(oldest);
    }
  }

  resetCycle(): void {
    this.index = 0;
    this.playedIds.clear();
  }
}
