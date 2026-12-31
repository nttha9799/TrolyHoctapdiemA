"use client";

import React, { useCallback, useEffect, useRef } from "react";
import type { PdfInkPoint, PdfInkStroke, PdfInkTool } from "@/types/database";
import { cn } from "@/lib/utils";

export type PdfInkOverlayTool = PdfInkTool | "eraser";
export type PdfInkSizePreset = "thin" | "medium" | "thick";

export const INK_SIZE_PX: Record<PdfInkTool, Record<PdfInkSizePreset, number>> = {
  pen: {
    thin: 1.8,
    medium: 3.2,
    thick: 5.5,
  },
  highlighter: {
    thin: 10,
    medium: 16,
    thick: 24,
  },
};

export function resolvePdfInkShortcut(event: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}): "undo" | "redo" | null {
  if ((!event.ctrlKey && !event.metaKey) || event.altKey) return null;
  const k = event.key.toLowerCase();
  if (k === "z" && !event.shiftKey) return "undo";
  if ((k === "z" && event.shiftKey) || k === "y") return "redo";
  return null;
}

export interface PdfInkOverlayProps {
  strokes: PdfInkStroke[];
  visible: boolean;
  active: boolean;
  tool: PdfInkOverlayTool;
  color: string;
  sizePreset: PdfInkSizePreset;
  pencilOnly: boolean;
  onStrokesChange: (nextStrokes: PdfInkStroke[]) => void;
}

function pointToSegmentDistPct(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0.00001) {
    return Math.hypot(px - ax, py - ay);
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return Math.hypot(px - projX, py - projY);
}

function strokeHitTestPct(stroke: PdfInkStroke, px: number, py: number, thresholdPct = 1.9): boolean {
  const pts = stroke.points;
  if (pts.length === 0) return false;
  if (pts.length === 1) {
    return Math.hypot(px - pts[0].x_pct, py - pts[0].y_pct) <= thresholdPct;
  }
  for (let i = 1; i < pts.length; i += 1) {
    const dist = pointToSegmentDistPct(
      px,
      py,
      pts[i - 1].x_pct,
      pts[i - 1].y_pct,
      pts[i].x_pct,
      pts[i].y_pct
    );
    if (dist <= thresholdPct) return true;
  }
  return false;
}

function drawSmoothStrokePath(
  ctx: CanvasRenderingContext2D,
  stroke: PdfInkStroke,
  cssWidth: number,
  cssHeight: number
) {
  const pts = stroke.points;
  if (pts.length === 0) return;

  const scaleFactor = Math.max(0.75, cssWidth / 640);
  const baseWidth = stroke.size * scaleFactor;

  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;

  if (pts.length === 1) {
    const x = (pts[0].x_pct / 100) * cssWidth;
    const y = (pts[0].y_pct / 100) * cssHeight;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1, baseWidth / 2), 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // Average pressure modulation subtly when stylus pressure is available
  let avgPressure = 0.5;
  if (stroke.tool === "pen") {
    let pSum = 0;
    let pCount = 0;
    for (const pt of pts) {
      if (typeof pt.p === "number" && pt.p > 0) {
        pSum += pt.p;
        pCount += 1;
      }
    }
    if (pCount > 0) {
      avgPressure = pSum / pCount;
    }
  }
  const pressureScale =
    stroke.tool === "pen" ? 0.78 + Math.min(1, Math.max(0, avgPressure)) * 0.44 : 1;
  ctx.lineWidth = Math.max(1, baseWidth * pressureScale);

  ctx.beginPath();
  const x0 = (pts[0].x_pct / 100) * cssWidth;
  const y0 = (pts[0].y_pct / 100) * cssHeight;
  ctx.moveTo(x0, y0);

  for (let i = 1; i < pts.length - 1; i += 1) {
    const xCurr = (pts[i].x_pct / 100) * cssWidth;
    const yCurr = (pts[i].y_pct / 100) * cssHeight;
    const xNext = (pts[i + 1].x_pct / 100) * cssWidth;
    const yNext = (pts[i + 1].y_pct / 100) * cssHeight;
    const midX = (xCurr + xNext) / 2;
    const midY = (yCurr + yNext) / 2;
    ctx.quadraticCurveTo(xCurr, yCurr, midX, midY);
  }

  const last = pts[pts.length - 1];
  ctx.lineTo((last.x_pct / 100) * cssWidth, (last.y_pct / 100) * cssHeight);
  ctx.stroke();
}

export function PdfInkOverlay({
  strokes,
  visible,
  active,
  tool,
  color,
  sizePreset,
  pencilOnly,
  onStrokesChange,
}: PdfInkOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const activeModeRef = useRef<"draw" | "erase" | null>(null);
  const draftStrokeRef = useRef<PdfInkStroke | null>(null);
  const strokesRef = useRef<PdfInkStroke[]>(strokes);
  strokesRef.current = strokes;

  const renderAllStrokes = useCallback(
    (extraDraft?: PdfInkStroke | null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const cssWidth = canvas.width / dpr;
      const cssHeight = canvas.height / dpr;

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (!visible || cssWidth <= 0 || cssHeight <= 0) {
        ctx.restore();
        return;
      }

      const list = extraDraft ? [...strokesRef.current, extraDraft] : strokesRef.current;
      if (list.length === 0) {
        ctx.restore();
        return;
      }

      const highlighters = list.filter((s) => s.tool === "highlighter");
      const pens = list.filter((s) => s.tool !== "highlighter");

      // Draw translucent highlighters into an isolated offscreen buffer so overlapping segments stay smooth
      if (highlighters.length > 0) {
        if (!offscreenRef.current) {
          offscreenRef.current = document.createElement("canvas");
        }
        const offscreen = offscreenRef.current;
        if (offscreen.width !== canvas.width || offscreen.height !== canvas.height) {
          offscreen.width = canvas.width;
          offscreen.height = canvas.height;
        }
        const offCtx = offscreen.getContext("2d");
        if (offCtx) {
          offCtx.save();
          offCtx.setTransform(1, 0, 0, 1, 0, 0);
          offCtx.clearRect(0, 0, offscreen.width, offscreen.height);
          offCtx.scale(dpr, dpr);
          for (const stroke of highlighters) {
            drawSmoothStrokePath(offCtx, stroke, cssWidth, cssHeight);
          }
          offCtx.restore();

          ctx.save();
          ctx.globalAlpha = 0.35;
          ctx.globalCompositeOperation = "multiply";
          ctx.drawImage(offscreen, 0, 0);
          ctx.restore();
        }
      }

      ctx.scale(dpr, dpr);
      for (const stroke of pens) {
        drawSmoothStrokePath(ctx, stroke, cssWidth, cssHeight);
      }

      ctx.restore();
    },
    [visible]
  );

  // Sync canvas buffer size to parent stage via ResizeObserver
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const syncSize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const targetW = Math.max(1, Math.round(rect.width * dpr));
      const targetH = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      renderAllStrokes(draftStrokeRef.current);
    };

    syncSize();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(syncSize);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [renderAllStrokes]);

  useEffect(() => {
    renderAllStrokes(draftStrokeRef.current);
  }, [strokes, visible, renderAllStrokes]);

  // Palm rejection on iPad Safari: prevent default touch scrolling ONLY when touch is Apple Pencil stylus
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !active) return;

    const handleTouchGuard = (e: TouchEvent) => {
      if (!pencilOnly) {
        if (e.cancelable) e.preventDefault();
        return;
      }
      const hasStylus = Array.from(e.touches).some(
        (t) => (t as Touch & { touchType?: string }).touchType === "stylus"
      );
      if (hasStylus && e.cancelable) {
        e.preventDefault();
      }
    };

    canvas.addEventListener("touchstart", handleTouchGuard, { passive: false });
    canvas.addEventListener("touchmove", handleTouchGuard, { passive: false });
    return () => {
      canvas.removeEventListener("touchstart", handleTouchGuard);
      canvas.removeEventListener("touchmove", handleTouchGuard);
    };
  }, [active, pencilOnly]);

  const toNormalizedPoint = (e: React.PointerEvent<HTMLCanvasElement>): PdfInkPoint | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const x_pct = Math.max(
      0,
      Math.min(100, Number((((e.clientX - rect.left) / rect.width) * 100).toFixed(2)))
    );
    const y_pct = Math.max(
      0,
      Math.min(100, Number((((e.clientY - rect.top) / rect.height) * 100).toFixed(2)))
    );
    const pt: PdfInkPoint = { x_pct, y_pct };
    if (e.pointerType === "pen" && typeof e.pressure === "number" && e.pressure > 0) {
      pt.p = Number(e.pressure.toFixed(2));
    }
    return pt;
  };

  const eraseAtPoint = (pt: PdfInkPoint) => {
    const curr = strokesRef.current;
    if (curr.length === 0) return;
    const filtered = curr.filter((stroke) => !strokeHitTestPct(stroke, pt.x_pct, pt.y_pct));
    if (filtered.length !== curr.length) {
      strokesRef.current = filtered;
      renderAllStrokes(null);
      onStrokesChange(filtered);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!active) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (pencilOnly && e.pointerType === "touch") {
      // Allow finger scrolling/pinch-zoom without drawing stray palm marks
      return;
    }

    const pt = toNormalizedPoint(e);
    if (!pt) return;

    e.stopPropagation();
    activePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors in synthetic events
    }

    if (tool === "eraser") {
      activeModeRef.current = "erase";
      draftStrokeRef.current = null;
      eraseAtPoint(pt);
      return;
    }

    activeModeRef.current = "draw";
    const resolvedTool: PdfInkTool = tool === "highlighter" ? "highlighter" : "pen";
    const draft: PdfInkStroke = {
      id: `stk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      tool: resolvedTool,
      color,
      size: INK_SIZE_PX[resolvedTool][sizePreset],
      points: [pt],
    };
    draftStrokeRef.current = draft;
    renderAllStrokes(draft);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!active || activePointerIdRef.current !== e.pointerId) return;
    const pt = toNormalizedPoint(e);
    if (!pt) return;

    if (activeModeRef.current === "erase") {
      eraseAtPoint(pt);
      return;
    }

    const draft = draftStrokeRef.current;
    if (!draft) return;
    const last = draft.points[draft.points.length - 1];
    if (last && Math.hypot(pt.x_pct - last.x_pct, pt.y_pct - last.y_pct) < 0.18) {
      return;
    }
    draft.points.push(pt);
    renderAllStrokes(draft);
  };

  const finishPointerStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    if (activeModeRef.current === "draw" && draftStrokeRef.current) {
      const completed = draftStrokeRef.current;
      draftStrokeRef.current = null;
      activeModeRef.current = null;
      const next = [...strokesRef.current, completed];
      strokesRef.current = next;
      renderAllStrokes(null);
      onStrokesChange(next);
      return;
    }

    draftStrokeRef.current = null;
    activeModeRef.current = null;
  };

  return (
    <canvas
      ref={canvasRef}
      aria-label="Lớp nét viết tay trên PDF"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishPointerStroke}
      onPointerCancel={finishPointerStroke}
      style={{
        touchAction: active ? (pencilOnly ? "pan-x pan-y pinch-zoom" : "none") : "auto",
      }}
      className={cn(
        "absolute inset-0 z-25 h-full w-full select-none transition-opacity",
        active ? "pointer-events-auto" : "pointer-events-none",
        active && (tool === "eraser" ? "cursor-cell" : "cursor-crosshair"),
        !visible && "opacity-0"
      )}
    />
  );
}
