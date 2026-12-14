interface SpeedMeterProps {
  speed: number;
  minSpeed: number;
  halfMinSpeed: number;
}

/** Live wrist speed against the full-dab and half-dab thresholds. */
export function SpeedMeter({ speed, minSpeed, halfMinSpeed }: SpeedMeterProps) {
  const max = Math.max(minSpeed * 2, 0.1);
  const percent = Math.min(100, Math.max(0, (speed / max) * 100));
  const thresholdPercent = 50;
  const halfPercent = Math.min(100, Math.max(0, (halfMinSpeed / max) * 100));
  const hot = speed >= minSpeed;

  return (
    <section className="speed-meter" aria-label="Live wrist speed">
      <div className="speed-heading">
        <span className="hud-label">WRIST SPEED</span>
        <span className={`speed-number${hot ? " is-hot" : ""}`}>
          {speed.toFixed(1)}
          <small> SHOULDERS/S</small>
        </span>
      </div>
      <div
        className="meter-track"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={Number(max.toFixed(2))}
        aria-valuenow={Number(speed.toFixed(2))}
        aria-label="Wrist speed in shoulder widths per second"
      >
        <div
          className={`meter-fill${hot ? " is-hot" : ""}${speed >= halfMinSpeed ? " is-half" : ""}`}
          style={{ width: `${percent}%` }}
        />
        <div
          className="meter-tick meter-tick--half"
          style={{ left: `${halfPercent}%` }}
          title={`Half dab threshold ${halfMinSpeed.toFixed(1)}`}
        />
        <div
          className="meter-tick meter-tick--snap"
          style={{ left: `${thresholdPercent}%` }}
          title={`Full dab threshold ${minSpeed.toFixed(1)}`}
        />
        <div className="meter-scale">
          <span>0</span>
          <span>{max.toFixed(1)}</span>
        </div>
      </div>
      <div className="meter-legend">
        <span>
          HALF <b>{halfMinSpeed.toFixed(1)}</b>
        </span>
        <span className="meter-legend-snap">
          SNAP <b>{minSpeed.toFixed(1)}</b> +
        </span>
      </div>
    </section>
  );
}
