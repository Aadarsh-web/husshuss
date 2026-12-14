import { useCallback, useEffect, useRef, useState } from "react";
import type {
  DabEvent,
  DetectionFrame,
  LiveStats,
  ModelStatus,
  Vec2,
} from "../types";
import { EMPTY_FRAME } from "../types";
import { DabDetector } from "../vision/dabDetector";
import { WRIST } from "../vision/geometry";
import {
  PoseTracker,
  handBoxes,
  toPixelPoints,
  toVisibilities,
} from "../vision/poseTracker";

interface UsePoseDetectionOptions {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  active: boolean;
  detector: DabDetector;
  onEvent: (event: DabEvent, wrist: Vec2 | null) => void;
  onStats: (stats: LiveStats) => void;
}

export interface UsePoseDetectionResult {
  frameRef: React.RefObject<DetectionFrame>;
  modelStatus: ModelStatus;
  modelError: string | null;
  retryModel: () => void;
}

function modelErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return `Pose model failed to load: ${error.message}`;
  }
  return "Pose model failed to load. Check the connection to the local server and retry.";
}

/**
 * Loads the MediaPipe Pose Landmarker, drives it from the camera's video
 * element, and feeds landmark frames into the DabDetector.
 */
export function usePoseDetection({
  videoRef,
  active,
  detector,
  onEvent,
  onStats,
}: UsePoseDetectionOptions): UsePoseDetectionResult {
  const frameRef = useRef<DetectionFrame>(EMPTY_FRAME);
  const trackerRef = useRef<PoseTracker | null>(null);
  const timestampRef = useRef(0);
  const callbacksRef = useRef({ onEvent, onStats });
  const [modelStatus, setModelStatus] = useState<ModelStatus>("idle");
  const [modelError, setModelError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const retryModel = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    callbacksRef.current = { onEvent, onStats };
  }, [onEvent, onStats]);

  useEffect(() => {
    if (!active) {
      frameRef.current = EMPTY_FRAME;
      return;
    }

    let cancelled = false;
    let animationFrame = 0;
    let lastVideoTime = -1;
    let previous = 0;
    let hasFrame = false;
    let fps = 0;
    let lastStatsAt = 0;

    const loop = () => {
      if (cancelled) return;
      animationFrame = requestAnimationFrame(loop);

      const video = videoRef.current;
      if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
      if (video.currentTime === lastVideoTime) return;
      lastVideoTime = video.currentTime;

      const tracker = trackerRef.current;
      if (!tracker) return;

      const now = performance.now() / 1000;
      if (!hasFrame) {
        hasFrame = true;
        previous = now;
      } else {
        const delta = Math.max(now - previous, 1e-6);
        previous = now;
        fps = fps ? 0.9 * fps + 0.1 / delta : 1 / delta;
      }

      const timestamp = Math.max(timestampRef.current + 1, Math.floor(performance.now()));
      timestampRef.current = timestamp;

      let result;
      try {
        result = tracker.detect(video, timestamp);
      } catch (caught) {
        cancelled = true;
        cancelAnimationFrame(animationFrame);
        try {
          tracker.close();
        } catch {
          // ignore shutdown errors
        }
        trackerRef.current = null;
        setModelStatus("error");
        setModelError(
          caught instanceof Error
            ? `Pose tracking stopped: ${caught.message}`
            : "Pose tracking stopped unexpectedly. Press retry.",
        );
        frameRef.current = EMPTY_FRAME;
        return;
      }

      // The camera may have been stopped while the synchronous detect ran.
      if (cancelled) return;

      const pose = result.landmarks?.[0];
      let points: Vec2[] | null = null;
      let visibility: number[] | null = null;
      let event: DabEvent | null = null;

      if (pose && pose.length >= 33) {
        const width = video.videoWidth;
        const height = video.videoHeight;
        points = toPixelPoints(pose, width, height);
        visibility = toVisibilities(pose);
        event = detector.update(points, visibility, now);
        frameRef.current = {
          landmarks: points,
          visibility,
          hands: handBoxes(points, visibility),
          poseSide: detector.poseSide,
          status: detector.poseSide ? "dab-pose" : "ready",
        };
      } else {
        event = detector.update(null, null, now);
        frameRef.current = EMPTY_FRAME;
      }

      if (event) {
        let wrist: Vec2 | null = null;
        if (points && visibility) {
          const index = event.side === "Left" ? WRIST.Left : WRIST.Right;
          if ((visibility[index] ?? 0) >= 0.5 && points[index]) wrist = points[index];
        }
        callbacksRef.current.onEvent(event, wrist);
      }

      const statsTime = performance.now() / 1000;
      if (event || statsTime - lastStatsAt >= 0.08) {
        lastStatsAt = statsTime;
        callbacksRef.current.onStats({
          speed: detector.speed,
          fps,
          poseSide: detector.poseSide,
          status: frameRef.current.status,
          sweepInfo: detector.sweepInfo ? { ...detector.sweepInfo } : null,
        });
      }
    };

    const begin = async () => {
      if (!trackerRef.current) {
        setModelStatus("loading");
        setModelError(null);
        try {
          const tracker = await PoseTracker.create();
          if (cancelled) {
            tracker.close();
            return;
          }
          trackerRef.current = tracker;
          setModelStatus("ready");
        } catch (caught) {
          if (!cancelled) {
            setModelStatus("error");
            setModelError(modelErrorMessage(caught));
          }
          return;
        }
      }
      if (!cancelled) loop();
    };

    void begin();

    return () => {
      cancelled = true;
      cancelAnimationFrame(animationFrame);
    };
  }, [active, videoRef, detector, attempt]);

  // The model lives across camera stop/start, but is always closed on unmount.
  useEffect(() => {
    return () => {
      try {
        trackerRef.current?.close();
      } catch {
        // ignore shutdown errors
      }
      trackerRef.current = null;
    };
  }, []);

  return { frameRef, modelStatus, modelError, retryModel };
}
