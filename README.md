# HUSS HUSS — Browser Dab Tracker

A browser recreation of [zoeRam1/husshuss](https://github.com/zoeRam1/husshuss): a webcam dab detector that recognises **full dabs**, **half dabs** and **slow dabs**, then throws a HUSS at your hand and plays the original HUSS sounds.

All pose processing happens locally in the tab with MediaPipe Pose Landmarker. There is no backend, no upload and no account.

## Run it

Requirements:

- Node.js 20.19+ (Vite 8)
- A webcam
- Chrome, Firefox or Safari, served over `localhost` or HTTPS (browsers block cameras on plain HTTP origins)
- Stand back so your head, shoulders and both hands are in frame

```bash
npm install
npm run dev
```

Open the URL printed by Vite and press **START CAMERA**.

Production build and preview:

```bash
npm run build
npm run preview
```

Tests and type checking:

```bash
npm test
npm run typecheck
```

The pose model and MediaPipe WASM runtime are committed under `public/`, so the built app does not download anything from Google at runtime.

## Gesture rules

The detector is a direct TypeScript port of `dabs.py` from the original repository.

### Full dab

One arm is straight and raised diagonally outward while the other is folded across the face. The pose checks are:

- straight arm: elbow angle ≥ 140°, reach ≥ 0.9 shoulder widths, raised 5°–85°
- folded arm: elbow angle ≤ 100°, elbow/wrist across the chest and face
- the folded forearm passes within 0.6 shoulder widths of the head

The peak wrist speed over the movement history must reach the **full-dab threshold** (default **3 shoulder-widths per second**). The pose must be visible for 2 consecutive frames. Holding the pose does not re-trigger; you must leave it for 0.25 s before another full dab can count.

### Half dab

Both wrists sweep toward the same side:

- at least 3 frames inside a 0.35 s window
- each wrist travels at least 0.35 shoulder widths
- each wrist reaches 2 shoulder-widths per second (default)
- a 0.12 s delay lets a sweep turn into a full dab without also counting as a half
- sweeping back the other way counts as another half dab
- dropping the arms soon after a full dab is ignored

### Slow dab

The pose is correct but the wrist speed is below the full-dab threshold. The HUD shows **TOO SLOW — SNAP IT!**, but nothing is counted, no HUSS appears and no sound plays.

### Movement normalization

Wrist movement is measured relative to the midpoint between the shoulders and divided by shoulder width. Walking, leaning or moving across the room does not create speed. Low-visibility arm landmarks reject the frame.

The defaults match the original Python implementation:

| Setting | Default |
| --- | --- |
| Full dab speed | 3.0 shoulder widths / second |
| Half dab speed | 2.0 shoulder widths / second |
| Pose confirmation | 2 frames |
| Pose release | 0.25 s |
| Movement history | 0.45 s |
| Half-dab sweep window | 0.35 s |
| Half-dab travel | 0.35 shoulder widths |
| Half-dab confirmation delay | 0.12 s |
| Half-dab cooldown | 0.3 s |
| Ignore sweeps after dab | 0.6 s |
| Tracking gap reset | 0.25 s |

## Interface

- Large mirrored webcam viewport
- Full-dab, half-dab and best-speed counters
- Live wrist-speed meter with half-dab and full-dab threshold markers
- FPS and camera/tracking status
- Corner-bracket hand boxes; the dabbing hand and arm turn gold while the pose is held
- Short-corner viewport frame, scanlines, ticker and animated HUSS wordmark
- **HUSS** pops at the dabbing hand with a cycling colour and random tilt and size; they pop in, float up and fade over about one second. Multiple HUSSes can coexist and new ones avoid existing ones.
- Original `huss1.wav`…`huss6.wav` samples play in order, one per successful gesture
- Debug mode with pose side, wrist speed, sweep direction, sweep distance and sweep speed

## Controls

- **Start / Stop camera** (also available over the viewport)
- **Full dab snap** sensitivity: 1.0–6.0
- **Half dab sweep** sensitivity: 1.0–4.0
- **Sound on/off** and volume
- **Reset counters**
- **Debug readout**

Changing a threshold applies immediately. Clicking start also unlocks the browser audio context and preloads the six WAV files.

## Project layout

```
src/
  App.tsx                    state, event routing, layout
  main.tsx
  components/
    Webcam.tsx               camera viewport, permission/error gates
    HUD.tsx                  counters, status, FPS
    SpeedMeter.tsx           live speed against both thresholds
    HUSSOverlay.tsx          canvas landmarks, hand brackets, HUSS pops
    Controls.tsx             camera, sensitivity, sound, debug
  vision/
    geometry.ts              angle, body frame, dab pose rules
    dabDetector.ts           temporal detector (exact Python port)
    poseTracker.ts           MediaPipe model + WASM loading, hand boxes
  audio/
    soundManager.ts          Web Audio playback, cycling, dedupe, volume
  hooks/
    useCamera.ts             MediaStream lifecycle and permission errors
    usePoseDetection.ts      landmarker loop, RAF and cleanup
  effects/
    hussAnimations.ts        pop placement, colour, life and visual state
  types/
    index.ts
  styles/
    globals.css
    animations.css
public/
  audio/                     original huss1–6.wav
  models/                    pose_landmarker_full.task
  wasm/                      MediaPipe vision runtime
tests/
  geometry.test.ts           pose rules and degenerate input
  dabDetector.test.ts        full/half/slow/release/dedupe behaviour
  detectorParity.test.ts     same frames through original Python and TS
  soundManager.test.ts       one sound per event, cycling, mute, dedupe
  hussAnimations.test.ts     placement, randomness, life/fade
  assets.test.ts             audio, model and WASM presence
  render.test.tsx            full page renders without browser APIs
  fixtures/                  generated parity inputs/results
  parity/                    reference fixture generator (development only)
```

## Verification

Automated coverage:

- **84 tests** across geometry, gesture detection, parity, sound, animation, bundled assets and page rendering
- **31 parity scenarios** generated by running the same timestamped landmark frames through the original Python `DabDetector`. The TypeScript detector must produce the same event kinds, sides, speeds and times. Scenarios include full dabs, half dabs, slow dabs, repeated gestures, releases, fast drops, small sweeps, walking, hidden landmarks, thresholds, scale, tilt, jitter and a sweep that becomes a full dab.
- Sound tests cover slow-dab silence, duplicate event IDs, cycling order, mute, volume clamping and backend failure.
- Asset tests verify all six WAV files, the full pose model and the local WASM runtime.
- `npm run build` passes and the production preview serves the model, WASM runtime and audio files with HTTP 200.

Environment limitation: **a physical webcam and real human dabs could not be tested in this environment.** Detection correctness is verified against the original Python implementation and synthetic landmark sequences, not against a live camera feed. The production build was served with `npm run preview` and the page, model, WASM runtime and audio files all returned HTTP 200, but this environment has no installed browser engine, so the camera permission flow, MediaPipe runtime and canvas overlay were not exercised interactively here.

Optionally, `tests/browser/smoke.mjs` is a Playwright script that launches Chromium with a fake camera, checks the page boots, starts/stops the camera, confirms the local model and WASM are fetched, and screenshots the result. It requires Playwright and a Chromium build to be installed separately:

```bash
npm run build
npx vite preview --port 4300 --bypass-lock &
node tests/browser/smoke.mjs http://localhost:4300
```

## Notes on the port

- The original app downloads a 9 MB pose model into memory at startup. The browser port vendors the same full float16 pose model and MediaPipe WASM runtime in `public/`, so startup is local.
- Detection uses the **unmirrored** camera coordinates; only the display is mirrored, so the person's own left/right sides stay correct.
- The original plays audio with macOS `afplay`; this port uses Web Audio, unlocked by the start-camera click, with the same six WAV files in the same order.
- HUSS pops are drawn on an HTML canvas over the video, mirroring the OpenCV overlay in the Python app (same colour palette, tilt range, size range, pop-in, upward float and one-second life).
- Counters, best speed and thresholds live only in the page session. Nothing is stored or sent anywhere.

## Troubleshooting

- **Camera blocked**: allow camera access in the browser's site settings and press retry. The page must be on `localhost` or HTTPS.
- **No camera found / camera busy**: plug in a webcam or close the app using it.
- **Vision offline**: the pose model or WASM failed to load. Press **RELOAD MODEL**; if it persists, confirm that `public/models` and `public/wasm` are being served by your web server.
- **Dabs not registering**: stand further back, keep both arms in frame, face a light, and lower the full-dab snap threshold.
- **No sound**: start the camera with a click first, turn sound on and raise the volume.

## Credits

- Original Python project: [zoeRam1/husshuss](https://github.com/zoeRam1/husshuss)
- Pose estimation: [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) (Apache 2.0)
- Fonts: Archivo Black and Space Mono via Fontsource (SIL Open Font License)
- HUSS sounds: the original `sounds/huss1.wav`–`huss6.wav` assets from the source project
