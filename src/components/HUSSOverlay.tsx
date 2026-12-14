import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from "react";
import type { DabEvent, Vec2 } from "../types";
import {
  GOLD,
  MINT,
  POP_LIFE,
  VIOLET,
  hussVisual,
  makePop,
  type HussPop,
} from "../effects/hussAnimations";

export interface HUSSOverlayHandle {
  spawn: (event: DabEvent, wrist: Vec2 | null) => void;
  clear: () => void;
}

interface HUSSOverlayProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  frameRef: React.RefObject<import("../types").DetectionFrame>;
}

interface ViewSize {
  width: number;
  height: number;
}

const HAND_COLOR = { Left: MINT, Right: VIOLET } as const;

/** Canvas landmark/hand overlay plus the floating HUSS animation layer. */
export const HUSSOverlay = forwardRef<HUSSOverlayHandle, HUSSOverlayProps>(
  function HUSSOverlay({ videoRef, frameRef }, ref) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const sizeRef = useRef<ViewSize>({ width: 1280, height: 720 });
    const popsRef = useRef<HussPop[]>([]);
    const spawnCount = useRef(0);

    useImperativeHandle(
      ref,
      () => ({
        spawn(_event: DabEvent, wrist: Vec2 | null) {
          const { width, height } = sizeRef.current;
          const video = videoRef.current;
          let hand: [number, number] | null = null;

          if (wrist && video && video.videoWidth && video.videoHeight) {
            const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
            const offsetX = (width - video.videoWidth * scale) / 2;
            const offsetY = (height - video.videoHeight * scale) / 2;
            hand = [
              offsetX + (video.videoWidth - wrist[0]) * scale,
              offsetY + wrist[1] * scale,
            ];
          }

          const now = performance.now() / 1000;
          popsRef.current.push(
            makePop(spawnCount.current, hand, width, height, now, popsRef.current),
          );
          spawnCount.current += 1;
        },
        clear() {
          popsRef.current = [];
        },
      }),
      [videoRef],
    );

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      let animationFrame = 0;

      const render = () => {
        animationFrame = requestAnimationFrame(render);
        const rect = canvas.getBoundingClientRect();
        const width = Math.max(1, rect.width);
        const height = Math.max(1, rect.height);
        sizeRef.current = { width, height };

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const pixelWidth = Math.round(width * dpr);
        const pixelHeight = Math.round(height * dpr);
        if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
          canvas.width = pixelWidth;
          canvas.height = pixelHeight;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);

        const frame = frameRef.current;
        const video = videoRef.current;
        const now = performance.now() / 1000;

        if (frame.landmarks && video && video.videoWidth && video.videoHeight) {
          drawBody(ctx, frame.landmarks, frame.poseSide, video.videoWidth, video.videoHeight, width, height);
          drawHands(ctx, frame.hands, frame.poseSide, video.videoWidth, video.videoHeight, width, height);
        }

        popsRef.current = popsRef.current.filter((pop) => drawPop(ctx, pop, now, width));
      };

      animationFrame = requestAnimationFrame(render);
      return () => cancelAnimationFrame(animationFrame);
    }, [videoRef, frameRef]);

    return (
      <canvas
        ref={canvasRef}
        className="overlay-canvas"
        aria-hidden="true"
      />
    );
  },
);

function mapPoint(
  point: Vec2,
  videoWidth: number,
  videoHeight: number,
  width: number,
  height: number,
): [number, number] {
  const scale = Math.max(width / videoWidth, height / videoHeight);
  const offsetX = (width - videoWidth * scale) / 2;
  const offsetY = (height - videoHeight * scale) / 2;
  return [offsetX + (videoWidth - point[0]) * scale, offsetY + point[1] * scale];
}

function drawBody(
  ctx: CanvasRenderingContext2D,
  points: Vec2[],
  dabSide: string | null,
  videoWidth: number,
  videoHeight: number,
  width: number,
  height: number,
): void {
  const at = (index: number) => mapPoint(points[index], videoWidth, videoHeight, width, height);
  const segments: Array<[number, number, string]> = [
    [11, 12, "rgba(245,247,250,0.35)"],
    [11, 23, "rgba(245,247,250,0.16)"],
    [12, 24, "rgba(245,247,250,0.16)"],
    [11, 13, "rgba(245,247,250,0.30)"],
    [13, 15, "rgba(245,247,250,0.30)"],
    [12, 14, "rgba(245,247,250,0.30)"],
    [14, 16, "rgba(245,247,250,0.30)"],
  ];

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  for (const [from, to, color] of segments) {
    const a = at(from);
    const b = at(to);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    const activeArm =
      dabSide === "Left" ? (from === 11 || from === 13) : dabSide === "Right" ? (from === 12 || from === 14) : false;
    if (activeArm) {
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 3.5;
      ctx.shadowColor = GOLD;
      ctx.shadowBlur = 14;
    } else {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.4;
      ctx.shadowBlur = 0;
    }
    ctx.stroke();
  }

  ctx.shadowBlur = 0;
  for (const index of [11, 12, 13, 14, 15, 16]) {
    if (!points[index]) continue;
    const [x, y] = at(index);
    const elbow = index === 13 || index === 14;
    ctx.beginPath();
    ctx.arc(x, y, elbow ? 3 : 2.2, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(245,247,250,0.8)";
    ctx.fill();
  }
  ctx.restore();
}

function drawHands(
  ctx: CanvasRenderingContext2D,
  hands: Array<{ side: "Left" | "Right"; centerX: number; centerY: number; half: number }>,
  dabSide: string | null,
  videoWidth: number,
  videoHeight: number,
  width: number,
  height: number,
): void {
  const scale = Math.max(width / videoWidth, height / videoHeight);
  const offsetX = (width - videoWidth * scale) / 2;
  const offsetY = (height - videoHeight * scale) / 2;

  for (const hand of hands) {
    const color = hand.side === dabSide ? GOLD : HAND_COLOR[hand.side];
    const centerX = offsetX + (videoWidth - hand.centerX) * scale;
    const centerY = offsetY + hand.centerY * scale;
    const half = hand.half * scale;
    const x0 = Math.max(0, centerX - half);
    const y0 = Math.max(0, centerY - half);
    const x1 = Math.min(width - 1, centerX + half);
    const y1 = Math.min(height - 1, centerY + half);
    if (x1 <= x0 || y1 <= y0) continue;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.9;

    // Thin full box, like the original hand-tracking frame.
    ctx.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0, y1 - y0);

    // Thick corner brackets.
    const arm = Math.max(8, Math.min(16, (x1 - x0) / 3));
    ctx.lineWidth = 3;
    ctx.lineCap = "square";
    for (const [x, y, dx, dy] of [
      [x0, y0, 1, 1],
      [x1, y0, -1, 1],
      [x0, y1, 1, -1],
      [x1, y1, -1, -1],
    ]) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + arm * dx, y);
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + arm * dy);
      ctx.stroke();
    }

    const text = hand.side.toUpperCase() + (hand.side === dabSide ? " / DAB" : "");
    ctx.globalAlpha = 1;
    ctx.font = '600 10px "Space Mono", "Courier New", monospace';
    const textWidth = ctx.measureText(text).width;
    const labelHeight = 18;
    const labelAbove = y0 >= labelHeight + 12;
    const labelY = labelAbove ? y0 - labelHeight - 6 : y1 + 6;
    const labelX = Math.min(Math.max(0, x0), Math.max(0, width - textWidth - 16));

    ctx.fillStyle = "rgba(25,20,18,0.9)";
    ctx.fillRect(labelX, labelY, textWidth + 16, labelHeight);
    ctx.fillStyle = color;
    ctx.fillRect(labelX, labelY, 2, labelHeight);
    ctx.fillStyle = "#F5F7FA";
    ctx.textBaseline = "middle";
    ctx.fillText(text, labelX + 8, labelY + labelHeight / 2 + 0.5);
    ctx.restore();
  }
}

function drawPop(
  ctx: CanvasRenderingContext2D,
  pop: HussPop,
  now: number,
  viewportWidth: number,
): boolean {
  const visual = hussVisual(pop, now);
  if (!visual || now - pop.born >= POP_LIFE) return false;

  // Keep the word inside narrow screens while staying huge on desktop.
  const responsive = Math.min(1, Math.max(0.55, viewportWidth / 980));
  const fontSize = visual.fontSize * responsive;

  ctx.save();
  ctx.globalAlpha = visual.opacity;
  ctx.translate(pop.x, pop.y - visual.rise);
  ctx.rotate((-pop.angle * Math.PI) / 180);
  ctx.font = `400 ${fontSize}px "Archivo Black", "Arial Black", Impact, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;

  // Thick dark outline + coloured face, like the OpenCV original.
  ctx.strokeStyle = "#140F0D";
  ctx.lineWidth = Math.max(4, fontSize * 0.13);
  ctx.strokeText("HUSS", 0, 0);
  ctx.fillStyle = pop.color;
  ctx.fillText("HUSS", 0, 0);

  ctx.restore();
  return true;
}
