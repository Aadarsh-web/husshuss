import type { ReactNode } from "react";
import type { CameraStatus, ModelStatus } from "../types";

interface WebcamProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  cameraStatus: CameraStatus;
  cameraError: string | null;
  modelStatus: ModelStatus;
  modelError: string | null;
  onStart: () => void;
  onRetryModel: () => void;
  children: ReactNode;
}

export function Webcam({
  videoRef,
  cameraStatus,
  cameraError,
  modelStatus,
  modelError,
  onStart,
  onRetryModel,
  children,
}: WebcamProps) {
  const live = cameraStatus === "ready";

  return (
    <div className="viewport" data-live={live}>
      <video
        ref={videoRef}
        className="webcam"
        muted
        playsInline
        autoPlay
        aria-label="Mirrored camera feed with dab tracking"
      />

      <div className="viewport-scanlines" aria-hidden="true" />
      <div className="viewport-vignette" aria-hidden="true" />

      {live && (
        <>
          <div className="viewport-live-tag">
            <span className="rec-dot" />
            LIVE / MIRRORED
          </div>
          <div className="viewport-hint">RELEASE THE POSE TO RELOAD A DAB</div>
        </>
      )}

      {children}

      <div className="frame-corners" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </div>

      {modelStatus === "loading" && live && (
        <div className="vision-chip">
          <span className="vision-spinner" aria-hidden="true" />
          LOADING POSE MODEL
        </div>
      )}

      {modelStatus === "error" && live && (
        <div className="vision-fault" role="alert">
          <span className="eyebrow">VISION OFFLINE</span>
          <p>{modelError ?? "The pose model could not be loaded."}</p>
          <button type="button" className="btn btn--small" onClick={onRetryModel}>
            RELOAD MODEL
          </button>
        </div>
      )}

      {cameraStatus !== "ready" && (
        <div className="camera-gate">
          <div className="camera-gate-inner">
            <span className="eyebrow">
              {cameraStatus === "requesting"
                ? "PERMISSION"
                : cameraStatus === "error"
                  ? "CAMERA ERROR"
                  : "LOCAL VISION / NO UPLOAD"}
            </span>
            <h2>
              {cameraStatus === "requesting"
                ? "OPENING THE EYE…"
                : cameraStatus === "error"
                  ? "NO SIGNAL."
                  : "LET'S SEE THAT DAB."}
            </h2>
            <p>
              {cameraStatus === "error"
                ? cameraError ?? "The camera could not be started."
                : cameraStatus === "requesting"
                  ? "Allow camera access in the browser prompt. Nothing is recorded or uploaded."
                  : "Stand back so your head, shoulders and both arms are in frame. Everything runs locally in this tab."}
            </p>
            <button
              type="button"
              className="btn btn--primary"
              onClick={onStart}
              disabled={cameraStatus === "requesting"}
            >
              {cameraStatus === "requesting"
                ? "STARTING…"
                : cameraStatus === "error"
                  ? "RETRY CAMERA"
                  : "START CAMERA"}
            </button>
            <p className="camera-gate-note">
              Needs a webcam. Chrome, Firefox or Safari. HTTPS or localhost.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
