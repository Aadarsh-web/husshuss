import type { CameraStatus, LiveStats, ModelStatus } from "../types";

interface HUDProps {
  fullDabs: number;
  halfDabs: number;
  bestSpeed: number;
  stats: LiveStats;
  cameraStatus: CameraStatus;
  modelStatus: ModelStatus;
}

function statusLabel(
  cameraStatus: CameraStatus,
  modelStatus: ModelStatus,
  stats: LiveStats,
): { label: string; tone: string } {
  if (cameraStatus === "off") return { label: "CAMERA OFF", tone: "idle" };
  if (cameraStatus === "requesting") return { label: "REQUESTING CAMERA", tone: "waiting" };
  if (cameraStatus === "error") return { label: "CAMERA ERROR", tone: "bad" };
  if (modelStatus === "loading") return { label: "LOADING VISION", tone: "waiting" };
  if (modelStatus === "error") return { label: "VISION OFFLINE", tone: "bad" };
  if (modelStatus === "idle") return { label: "CAMERA READY", tone: "waiting" };
  if (stats.status === "no-person") return { label: "NO PERSON", tone: "idle" };
  if (stats.status === "dab-pose") return { label: "DAB POSE", tone: "hot" };
  return { label: "TRACKING", tone: "live" };
}

export function HUD({
  fullDabs,
  halfDabs,
  bestSpeed,
  stats,
  cameraStatus,
  modelStatus,
}: HUDProps) {
  const status = statusLabel(cameraStatus, modelStatus, stats);

  return (
    <section className="hud" aria-label="Dab statistics">
      <div className="hud-stat hud-stat--full">
        <span className="hud-label">FULL DABS</span>
        <span className="hud-value">{String(fullDabs).padStart(2, "0")}</span>
      </div>
      <div className="hud-stat">
        <span className="hud-label">HALF DABS</span>
        <span className="hud-value">{String(halfDabs).padStart(2, "0")}</span>
      </div>
      <div className="hud-stat hud-stat--best">
        <span className="hud-label">BEST SNAP</span>
        <span className="hud-value">
          {bestSpeed.toFixed(1)}
          <small> SW/S</small>
        </span>
      </div>
      <div className={`hud-meta hud-meta--${status.tone}`}>
        <div className="hud-status" role="status" aria-live="polite">
          <span className="status-dot" />
          <span>{status.label}</span>
        </div>
        <div className="hud-fps">
          <span>{stats.fps.toFixed(1).padStart(4, "0")}</span> FPS
        </div>
      </div>
    </section>
  );
}
