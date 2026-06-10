"use client";

import { useEffect, useRef } from "react";

interface Streak {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
  hot: boolean; // accent-colored
}

/**
 * Wind-streak particles — the night air rushing past. Idle screen only,
 * never intercepts the pointer, disabled with prefers-reduced-motion.
 */
export default function ParticleField() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    let raf = 0;
    let w = 0;
    let h = 0;
    let streaks: Streak[] = [];

    const accentTriplet = () =>
      getComputedStyle(document.documentElement)
        .getPropertyValue("--accent")
        .trim()
        .split(/\s+/)
        .join(",");

    const resize = () => {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
      const n = Math.min(90, Math.round(w / 18));
      streaks = Array.from({ length: n }, () => spawn(true));
    };

    const spawn = (anywhere: boolean): Streak => ({
      x: anywhere ? Math.random() * w : w + 200,
      y: Math.random() * h,
      len: 30 + Math.random() * 150,
      speed: 2.5 + Math.random() * 7,
      alpha: 0.03 + Math.random() * 0.12,
      hot: Math.random() < 0.18,
    });

    const frame = () => {
      ctx.clearRect(0, 0, w, h);
      const accent = accentTriplet();
      for (let i = 0; i < streaks.length; i++) {
        const s = streaks[i];
        s.x -= s.speed;
        if (s.x + s.len < -50) streaks[i] = spawn(false);
        const grad = ctx.createLinearGradient(s.x, s.y, s.x + s.len, s.y);
        const color = s.hot ? accent : "200,210,235";
        grad.addColorStop(0, `rgba(${color},0)`);
        grad.addColorStop(1, `rgba(${color},${s.alpha})`);
        ctx.strokeStyle = grad;
        ctx.lineWidth = s.hot ? 1.6 : 1;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x + s.len, s.y + s.len * 0.04);
        ctx.stroke();
      }
      raf = requestAnimationFrame(frame);
    };

    resize();
    window.addEventListener("resize", resize);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 z-10 mix-blend-screen"
    />
  );
}
