import type { CSSProperties } from "react";
import type { CameraStatus, LiveStats, ModelStatus } from "../types";

interface ControlsProps {
  cameraStatus: CameraStatus;
  modelStatus: ModelStatus;
  minSpeed: number;
  halfMinSpeed: number;
  soundOn: boolean;
  volume: number;
  debug: boolean;
  stats: LiveStats;
  swipeTravel: number;
  onStart: () => void;
  onStop: () => void;
  onMinSpeed: (value: number) => void;
  onHalfMinSpeed: (value: number) => void;
  onSoundOn: (value: boolean) => void;
  onVolume: (value: number) => void;
  onDebug: (value: boolean) => void;
  onReset: () => void;
}

function rangeStyle(value: number, min: number, max: number): CSSProperties {
  const percent = ((value - min) / (max - min)) * 100;
  return { "--range-fill": `${percent}%` } as CSSProperties;
}

export function Controls({
  cameraStatus,
  modelStatus,
  minSpeed,
  halfMinSpeed,
  soundOn,
  volume,
  debug,
  stats,
  swipeTravel,
  onStart,
  onStop,
  onMinSpeed,
  onHalfMinSpeed,
  onSoundOn,
  onVolume,
  onDebug,
  onReset,
}: ControlsProps) {
  const running = cameraStatus === "ready" || cameraStatus === "requesting";
  const startLabel =
    cameraStatus === "requesting"
      ? "STARTING…"
      : cameraStatus === "error"
        ? "RETRY CAMERA"
        : "START CAMERA";

  return (
    <aside className="controls" aria-label="Controls">
      <div className="control-section">
        <div className="section-heading">
          <span className="section-index">01</span>
          <h2>CAMERA</h2>
        </div>
        <button
          type="button"
          className={`btn btn--primary${running ? " btn--stop" : ""}`}
          onClick={running && cameraStatus === "ready" ? onStop : onStart}
          disabled={cameraStatus === "requesting"}
        >
          {running && cameraStatus === "ready" ? "STOP CAMERA" : startLabel}
        </button>
        <p className="control-note">
          {cameraStatus === "off"
            ? "Your feed never leaves this browser tab."
            : cameraStatus === "error"
              ? "Check browser permissions, then retry."
              : cameraStatus === "requesting"
                ? "Waiting for camera permission…"
                : modelStatus === "ready"
                  ? "Mirrored feed live. Stand back so both arms are in frame."
                  : modelStatus === "error"
                    ? "Vision failed to load. Restart the camera to retry."
                    : "Camera live. Loading the pose model…"}
        </p>
        <button type="button" className="btn btn--quiet" onClick={onReset}>
          RESET COUNTERS
        </button>
      </div>

      <div className="control-section">
        <div className="section-heading">
          <span className="section-index">02</span>
          <h2>SENSITIVITY</h2>
        </div>

        <label className="slider-row">
          <span className="slider-label">
            FULL DAB SNAP
            <output>{minSpeed.toFixed(1)}</output>
          </span>
          <input
            type="range"
            min={1}
            max={6}
            step={0.1}
            value={minSpeed}
            style={rangeStyle(minSpeed, 1, 6)}
            onChange={(event) => onMinSpeed(Number(event.target.value))}
            aria-label="Full dab speed threshold in shoulder widths per second"
          />
          <span className="slider-note">Lower = easier to count a dab.</span>
        </label>

        <label className="slider-row">
          <span className="slider-label">
            HALF DAB SWEEP
            <output>{halfMinSpeed.toFixed(1)}</output>
          </span>
          <input
            type="range"
            min={1}
            max={4}
            step={0.1}
            value={halfMinSpeed}
            style={rangeStyle(halfMinSpeed, 1, 4)}
            onChange={(event) => onHalfMinSpeed(Number(event.target.value))}
            aria-label="Half dab sideways speed threshold in shoulder widths per second"
          />
          <span className="slider-note">Both wrists must sweep this fast.</span>
        </label>
      </div>

      <div className="control-section">
        <div className="section-heading">
          <span className="section-index">03</span>
          <h2>SOUND</h2>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={soundOn}
          className={`toggle${soundOn ? " is-on" : ""}`}
          onClick={() => onSoundOn(!soundOn)}
        >
          <span className="toggle-track" aria-hidden="true">
            <span className="toggle-thumb" />
          </span>
          <span>{soundOn ? "SOUND ON" : "SOUND OFF"}</span>
        </button>
        <label className="slider-row slider-row--compact">
          <span className="slider-label">
            VOLUME
            <output>{Math.round(volume * 100)}</output>
          </span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            disabled={!soundOn}
            style={rangeStyle(volume, 0, 1)}
            onChange={(event) => onVolume(Number(event.target.value))}
            aria-label="HUSS sound volume"
          />
        </label>
        <p className="control-note">Original HUSS samples, one per successful gesture.</p>
      </div>

      <div className="control-section">
        <div className="section-heading">
          <span className="section-index">04</span>
          <h2>LAB</h2>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={debug}
          className={`toggle toggle--small${debug ? " is-on" : ""}`}
          onClick={() => onDebug(!debug)}
        >
          <span className="toggle-track" aria-hidden="true">
            <span className="toggle-thumb" />
          </span>
          <span>DEBUG READOUT</span>
        </button>

        {debug && (
          <div className="debug-panel" aria-live="polite">
            <dl>
              <div>
                <dt>POSE</dt>
                <dd>{stats.poseSide ? `${stats.poseSide.toUpperCase()} DAB` : "—"}</dd>
              </div>
              <div>
                <dt>WRIST SPEED</dt>
                <dd>{stats.speed.toFixed(2)} sw/s</dd>
              </div>
              <div>
                <dt>SWEEP DIR</dt>
                <dd>{stats.sweepInfo ? stats.sweepInfo.side.toUpperCase() : "—"}</dd>
              </div>
              <div>
                <dt>SWEEP DIST</dt>
                <dd>
                  {stats.sweepInfo ? stats.sweepInfo.distance.toFixed(2) : "—"} /{" "}
                  {swipeTravel.toFixed(2)}
                </dd>
              </div>
              <div>
                <dt>SWEEP SPEED</dt>
                <dd>
                  {stats.sweepInfo ? stats.sweepInfo.speed.toFixed(2) : "—"} /{" "}
                  {halfMinSpeed.toFixed(1)}
                </dd>
              </div>
            </dl>
            <p>Distances in shoulder widths. Speed in shoulder widths / second.</p>
          </div>
        )}
      </div>
    </aside>
  );
}
