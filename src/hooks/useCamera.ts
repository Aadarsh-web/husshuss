import { useCallback, useEffect, useRef, useState } from "react";
import type { CameraStatus } from "../types";

function cameraErrorMessage(error: unknown): string {
  if (!(error instanceof DOMException)) {
    return "Could not start the camera. Check your browser settings and try again.";
  }
  switch (error.name) {
    case "NotAllowedError":
    case "SecurityError":
      return "Camera blocked. Allow camera access for this site, then press retry.";
    case "NotFoundError":
    case "OverconstrainedError":
      return "No camera found. Plug one in, then press retry.";
    case "NotReadableError":
    case "AbortError":
      return "The camera is busy in another app. Close it, then press retry.";
    case "TypeError":
      return "A camera needs HTTPS or localhost. Open the site over a secure connection.";
    default:
      return error.message || "Could not start the camera. Press retry.";
  }
}

export interface UseCameraResult {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  status: CameraStatus;
  error: string | null;
  start: () => Promise<void>;
  stop: () => void;
}

/** Owns the MediaStream, mirrors nothing (CSS does), and always releases tracks. */
export function useCamera(): UseCameraResult {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const requestId = useRef(0);
  const [status, setStatus] = useState<CameraStatus>("off");
  const [error, setError] = useState<string | null>(null);

  const releaseStream = useCallback(() => {
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
    }
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.srcObject = null;
    }
  }, []);

  const stop = useCallback(() => {
    requestId.current += 1;
    releaseStream();
    setStatus("off");
    setError(null);
  }, [releaseStream]);

  const start = useCallback(async () => {
    const id = requestId.current + 1;
    requestId.current = id;

    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("error");
      setError(
        window.isSecureContext
          ? "This browser does not expose a camera to the page. Try a recent Chrome, Firefox or Safari."
          : "Camera access needs HTTPS or localhost. Open the site over a secure connection.",
      );
      return;
    }

    releaseStream();
    setStatus("requesting");
    setError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: "user",
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });

      // A stop()/restart happened while the permission prompt was open.
      if (requestId.current !== id) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }

      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        try {
          await video.play();
        } catch {
          // Muted autoplay can still be refused in unusual browser modes. The
          // feed is attached; the user can press play in the viewport.
        }
      }

      const track = stream.getVideoTracks()[0];
      track?.addEventListener("ended", () => {
        if (requestId.current !== id) return;
        releaseStream();
        setStatus("error");
        setError("The camera disconnected. Reconnect it, then press retry.");
      });

      if (requestId.current === id) setStatus("ready");
    } catch (caught) {
      if (requestId.current !== id) return;
      releaseStream();
      setStatus("error");
      setError(cameraErrorMessage(caught));
    }
  }, [releaseStream]);

  useEffect(() => {
    return () => {
      requestId.current += 1;
      releaseStream();
    };
  }, [releaseStream]);

  return { videoRef, status, error, start, stop };
}
