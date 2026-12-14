import { useCallback, useEffect, useRef, useState } from "react";
import { SoundManager } from "./audio/soundManager";
import { Controls } from "./components/Controls";
import { HUD } from "./components/HUD";
import { HUSSOverlay, type HUSSOverlayHandle } from "./components/HUSSOverlay";
import { SpeedMeter } from "./components/SpeedMeter";
import { Webcam } from "./components/Webcam";
import { describeEvent } from "./effects/hussAnimations";
import { useCamera } from "./hooks/useCamera";
import { usePoseDetection } from "./hooks/usePoseDetection";
import type { DabEvent, LiveStats, Vec2 } from "./types";
import { DabDetector } from "./vision/dabDetector";

const INITIAL_STATS: LiveStats = {
  speed: 0,
  fps: 0,
  poseSide: null,
  status: "no-person",
  sweepInfo: null,
};

interface Notice {
  id: number;
  event: DabEvent;
}

export default function App() {
  const [minSpeed, setMinSpeed] = useState(3.0);
  const [halfMinSpeed, setHalfMinSpeed] = useState(2.0);
  const [soundOn, setSoundOn] = useState(true);
  const [volume, setVolume] = useState(0.8);
  const [debug, setDebug] = useState(false);
  const [fullDabs, setFullDabs] = useState(0);
  const [halfDabs, setHalfDabs] = useState(0);
  const [bestSpeed, setBestSpeed] = useState(0);
  const [stats, setStats] = useState<LiveStats>(INITIAL_STATS);
  const [flash, setFlash] = useState<Notice | null>(null);
  const [slowNotice, setSlowNotice] = useState<Notice | null>(null);

  const noticeId = useRef(0);
  const overlayRef = useRef<HUSSOverlayHandle | null>(null);
  const detectorRef = useRef<DabDetector | null>(null);
  if (!detectorRef.current) detectorRef.current = new DabDetector(minSpeed, halfMinSpeed);
  const detector = detectorRef.current;

  const soundRef = useRef<SoundManager | null>(null);
  if (!soundRef.current) soundRef.current = new SoundManager();
  const soundManager = soundRef.current;

  const { videoRef, status: cameraStatus, error: cameraError, start: startCamera, stop: stopCamera } =
    useCamera();

  const handleEvent = useCallback(
    (event: DabEvent, wrist: Vec2 | null) => {
      if (event.kind === "slow") {
        setSlowNotice({ id: ++noticeId.current, event });
        return;
      }

      if (event.kind === "dab") setFullDabs((count) => count + 1);
      else setHalfDabs((count) => count + 1);
      setBestSpeed((best) => Math.max(best, event.speed));
      setFlash({ id: ++noticeId.current, event });
      overlayRef.current?.spawn(event, wrist);

      // The event id makes duplicate delivery of one gesture silent.
      const soundId = `${event.kind}|${event.side}|${event.time.toFixed(6)}`;
      void soundManager.playForEvent(event, soundId);
    },
    [soundManager],
  );

  const handleStats = useCallback((next: LiveStats) => setStats(next), []);

  const { frameRef, modelStatus, modelError, retryModel } = usePoseDetection({
    videoRef,
    active: cameraStatus === "ready",
    detector,
    onEvent: handleEvent,
    onStats: handleStats,
  });

  useEffect(() => {
    detector.minSpeed = minSpeed;
    detector.halfMinSpeed = halfMinSpeed;
  }, [detector, minSpeed, halfMinSpeed]);

  useEffect(() => {
    soundManager.setEnabled(soundOn);
  }, [soundManager, soundOn]);

  useEffect(() => {
    soundManager.setVolume(volume);
  }, [soundManager, volume]);

  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), 1600);
    return () => clearTimeout(timer);
  }, [flash]);

  useEffect(() => {
    if (!slowNotice) return;
    const timer = setTimeout(() => setSlowNotice(null), 1400);
    return () => clearTimeout(timer);
  }, [slowNotice]);

  useEffect(() => {
    if (cameraStatus !== "ready") setStats(INITIAL_STATS);
  }, [cameraStatus]);

  const handleStart = useCallback(() => {
    void soundManager.unlock();
    soundManager.preload();
    void startCamera();
  }, [soundManager, startCamera]);

  const handleStop = useCallback(() => {
    stopCamera();
    detector.reset();
    setStats(INITIAL_STATS);
    setFlash(null);
    setSlowNotice(null);
    overlayRef.current?.clear();
  }, [detector, stopCamera]);

  const handleReset = useCallback(() => {
    setFullDabs(0);
    setHalfDabs(0);
    setBestSpeed(0);
    setFlash(null);
    setSlowNotice(null);
    detector.reset();
    overlayRef.current?.clear();
  }, [detector]);

  const running = cameraStatus === "ready";

  return (
    <div className="app-shell">
      <div className="grain" aria-hidden="true" />

      <header className="masthead">
        <div className="brand">
          <span className="brand-kicker">BROWSER DAB MACHINE / LOCAL VISION</span>
          <h1 className="wordmark" aria-label="HUSS HUSS">
            <span className="wordmark-a">HUSS</span>
            <span className="wordmark-b">HUSS</span>
          </h1>
        </div>
        <p className="masthead-copy">
          One arm up. One arm across the face.
          <br />
          <em>Snap it.</em>
        </p>
        <div className="masthead-meta" aria-hidden="true">
          <span>POSE / 33PT</span>
          <span>NO CLOUD</span>
          <span>6 HUSSES</span>
        </div>
      </header>

      <div className="ticker" aria-hidden="true">
        <div className="ticker-track">
          {Array.from({ length: 6 }, (_, index) => (
            <span key={index}>
              DAB OR DIE <i>✳</i> WRIST SPEED IS THE LAW <i>✳</i> TOO SLOW — SNAP IT{" "}
              <i>✳</i> RELEASE TO RELOAD <i>✳</i>
            </span>
          ))}
        </div>
      </div>

      <main className="layout">
        <section className="stage" aria-label="Camera and dab tracker">
          <HUD
            fullDabs={fullDabs}
            halfDabs={halfDabs}
            bestSpeed={bestSpeed}
            stats={stats}
            cameraStatus={cameraStatus}
            modelStatus={modelStatus}
          />

          <Webcam
            videoRef={videoRef}
            cameraStatus={cameraStatus}
            cameraError={cameraError}
            modelStatus={modelStatus}
            modelError={modelError}
            onStart={handleStart}
            onRetryModel={retryModel}
          >
            <HUSSOverlay ref={overlayRef} videoRef={videoRef} frameRef={frameRef} />

            {flash && (
              <div
                key={flash.id}
                className={`event-flash event-flash--${flash.event.kind}`}
                role="status"
              >
                <strong>{flash.event.kind === "dab" ? "DAB!" : "HALF DAB!"}</strong>
                <span>{describeEvent(flash.event)}</span>
              </div>
            )}

            {slowNotice && (
              <div key={slowNotice.id} className="slow-flash" role="status">
                <strong>
                  TOO SLOW <span>— SNAP IT!</span>
                </strong>
                <span>{describeEvent(slowNotice.event)}</span>
              </div>
            )}
          </Webcam>

          <SpeedMeter speed={stats.speed} minSpeed={minSpeed} halfMinSpeed={halfMinSpeed} />

          <div className="stage-foot">
            <p>
              <span className={`tiny-dot${running ? " is-live" : ""}`} />
              Movement is measured against your shoulder width. Walking or leaning won't count.
            </p>
            <p className="stage-foot-threshold">
              SNAP ≥ {minSpeed.toFixed(1)} / SWEEP ≥ {halfMinSpeed.toFixed(1)} SW/S
            </p>
          </div>
        </section>

        <div className="right-rail">
          <Controls
            cameraStatus={cameraStatus}
            modelStatus={modelStatus}
            minSpeed={minSpeed}
            halfMinSpeed={halfMinSpeed}
            soundOn={soundOn}
            volume={volume}
            debug={debug}
            stats={stats}
            swipeTravel={detector.swipeTravel}
            onStart={handleStart}
            onStop={handleStop}
            onMinSpeed={setMinSpeed}
            onHalfMinSpeed={setHalfMinSpeed}
            onSoundOn={setSoundOn}
            onVolume={setVolume}
            onDebug={setDebug}
            onReset={handleReset}
          />

          <section className="howto" aria-label="How to dab">
            <div className="section-heading">
              <span className="section-index">05</span>
              <h2>THE RULES</h2>
            </div>
            <ol>
              <li>
                <b>FULL DAB</b>
                <span>Snap one arm up and out, fold the other across your face.</span>
              </li>
              <li>
                <b>HALF DAB</b>
                <span>Sweep both wrists fast toward the same side.</span>
              </li>
              <li>
                <b>RELEASE</b>
                <span>Drop the pose briefly before another dab counts.</span>
              </li>
            </ol>
            <p className="howto-note">
              Correct pose, no speed? You get the warning — no count, no HUSS.
            </p>
          </section>
        </div>
      </main>

      <footer className="footer">
        <span>RULES PORTED FROM THE ORIGINAL PYTHON DAB TRACKER</span>
        <span>MEDIAPIPE POSE LANDMARKER / ALL PROCESSING ON DEVICE</span>
        <span>HUSS SAMPLES: ORIGINAL SOUND FILES</span>
      </footer>
    </div>
  );
}
