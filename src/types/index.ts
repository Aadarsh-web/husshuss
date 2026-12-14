/** Shared types for the HUSSHUSS browser port. */

export type Side = "Left" | "Right";

export type DabEventKind = "dab" | "slow" | "half";

/** A point in image pixels. */
export type Vec2 = [number, number];

/** One wrist-movement sample. Distances are in shoulder widths. */
export interface Sample {
  time: number;
  wrists: [Vec2, Vec2];
  sideways: [number, number];
}

export interface DabEvent {
  kind: DabEventKind;
  /** dab: straight arm. half: side both arms swept toward. */
  side: Side;
  /** Fastest wrist speed in shoulder widths per second. */
  speed: number;
  time: number;
}

export interface Body {
  /** Point between the shoulders. */
  middle: Vec2;
  /** Shoulder width in pixels. */
  width: number;
  /** Unit direction toward the person's left. */
  left: Vec2;
  /** Unit direction toward the person's head. */
  up: Vec2;
}

export interface SweepInfo {
  side: Side;
  distance: number;
  speed: number;
}

/** A MediaPipe pose landmark reduced to the fields the app needs. */
export interface PoseLandmarkLike {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

/** Hand bracket box in source (unmirrored) image pixels. */
export interface HandBox {
  side: Side;
  centerX: number;
  centerY: number;
  half: number;
  visible: boolean;
}

export interface DetectionFrame {
  landmarks: Vec2[] | null;
  visibility: number[] | null;
  hands: HandBox[];
  poseSide: Side | null;
  status: "no-person" | "ready" | "dab-pose";
}

export type CameraStatus = "off" | "requesting" | "ready" | "error";
export type ModelStatus = "idle" | "loading" | "ready" | "error";

/** Values refreshed a few times per second for the HUD. */
export interface LiveStats {
  speed: number;
  fps: number;
  poseSide: Side | null;
  status: DetectionFrame["status"];
  sweepInfo: SweepInfo | null;
}

export const EMPTY_FRAME: DetectionFrame = {
  landmarks: null,
  visibility: null,
  hands: [],
  poseSide: null,
  status: "no-person",
};
