/**
 * MediaPipe Pose Landmarker loading and hand-box helpers.
 *
 * Model and WASM runtime are served from public/ so the production build is
 * self-contained after install.
 */
import {
  FilesetResolver,
  PoseLandmarker,
  type PoseLandmarkerResult,
} from "@mediapipe/tasks-vision";
import type { HandBox, PoseLandmarkLike, Side, Vec2 } from "../types";

const BASE_URL = import.meta.env.BASE_URL.endsWith("/")
  ? import.meta.env.BASE_URL
  : `${import.meta.env.BASE_URL}/`;

export const WASM_PATH = `${BASE_URL}wasm`;
export const MODEL_PATH = `${BASE_URL}models/pose_landmarker_full.task`;

/** MediaPipe landmark indexes used for each hand. Wrist, pinky, index, thumb. */
export const HAND_POINTS: Record<Side, readonly [number, number, number, number]> = {
  Left: [15, 17, 19, 21],
  Right: [16, 18, 20, 22],
};

export class PoseTracker {
  private constructor(private readonly landmarker: PoseLandmarker) {}

  static async create(): Promise<PoseTracker> {
    const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
    const options = {
      baseOptions: {
        modelAssetPath: MODEL_PATH,
        delegate: "GPU" as const,
      },
      runningMode: "VIDEO" as const,
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
      outputSegmentationMasks: false,
    };

    try {
      return new PoseTracker(await PoseLandmarker.createFromOptions(fileset, options));
    } catch {
      // Some machines/drivers don't expose a usable WebGL delegate.
      const cpuOptions = {
        ...options,
        baseOptions: { modelAssetPath: MODEL_PATH, delegate: "CPU" as const },
      };
      return new PoseTracker(await PoseLandmarker.createFromOptions(fileset, cpuOptions));
    }
  }

  detect(video: HTMLVideoElement, timestampMs: number): PoseLandmarkerResult {
    return this.landmarker.detectForVideo(video, timestampMs);
  }

  close(): void {
    this.landmarker.close();
  }
}

/** Convert normalized MediaPipe output into camera-pixel points. */
export function toPixelPoints(
  landmarks: PoseLandmarkLike[],
  width: number,
  height: number,
): Vec2[] {
  return landmarks.map((point) => [point.x * width, point.y * height]);
}

export function toVisibilities(landmarks: PoseLandmarkLike[]): number[] {
  return landmarks.map((point) =>
    typeof point.visibility === "number" && Number.isFinite(point.visibility)
      ? point.visibility
      : 1,
  );
}

/**
 * Corner-bracket boxes around each hand, using the same landmark set and
 * sizing rules as draw_hands() in the original app.
 */
export function handBoxes(points: Vec2[], visibility: number[] | null): HandBox[] {
  const boxes: HandBox[] = [];
  if (points.length < 23) return boxes;

  const shoulderWidth = Math.hypot(
    points[11][0] - points[12][0],
    points[11][1] - points[12][1],
  );
  const safeWidth = Number.isFinite(shoulderWidth) && shoulderWidth > 0 ? shoulderWidth : 200;

  for (const side of ["Left", "Right"] as const) {
    const indexes = HAND_POINTS[side];
    if (visibility && (visibility[indexes[0]] ?? 0) < 0.5) continue;
    const hand = indexes.map((index) => points[index]);
    if (hand.some((point) => !point || !Number.isFinite(point[0]) || !Number.isFinite(point[1]))) {
      continue;
    }

    const wrist = hand[0];
    const fingers: Vec2 = [
      (hand[1][0] + hand[2][0] + hand[3][0]) / 3,
      (hand[1][1] + hand[2][1] + hand[3][1]) / 3,
    ];
    const center: Vec2 = [
      wrist[0] + 0.9 * (fingers[0] - wrist[0]),
      wrist[1] + 0.9 * (fingers[1] - wrist[1]),
    ];
    let spread = 0;
    for (const point of hand) {
      spread = Math.max(spread, Math.hypot(point[0] - center[0], point[1] - center[1]));
    }
    const half = Math.max(1.4 * spread, 0.22 * safeWidth, 28);
    boxes.push({ side, centerX: center[0], centerY: center[1], half, visible: true });
  }
  return boxes;
}
