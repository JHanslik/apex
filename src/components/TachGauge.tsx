"use client";

import { useEffect, useRef, useState } from "react";

const CX = 110;
const CY = 112;
const R = 84;
const SWEEP = 240; // degrees, -120 → +120

/** Point on the dial at angle `a` (degrees, 0 = up) and radius `r`. */
function pt(a: number, r: number): [number, number] {
  const rad = (a * Math.PI) / 180;
  return [CX + r * Math.sin(rad), CY - r * Math.cos(rad)];
}

function arcPath(from: number, to: number, r: number): string {
  const [x1, y1] = pt(from, r);
  const [x2, y2] = pt(to, r);
  const large = to - from > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

/**
 * Tachometer-style score dial: the apex score (0–100) reads like RPM ×1000,
 * needle sweep + count-up on mount, redline above 85.
 */
export default function TachGauge({ score }: { score: number }) {
  const [armed, setArmed] = useState(false);
  const [displayed, setDisplayed] = useState(0);
  const rafRef = useRef(0);

  useEffect(() => {
    setArmed(false);
    setDisplayed(0);
    const t = setTimeout(() => setArmed(true), 80);

    const t0 = performance.now();
    const DUR = 1700;
    const count = (now: number) => {
      const k = Math.min(1, (now - t0) / DUR);
      const eased = 1 - Math.pow(1 - k, 3);
      setDisplayed(Math.round(eased * score));
      if (k < 1) rafRef.current = requestAnimationFrame(count);
    };
    rafRef.current = requestAnimationFrame(count);

    return () => {
      clearTimeout(t);
      cancelAnimationFrame(rafRef.current);
    };
  }, [score]);

  const needleDeg = -120 + ((armed ? score : 0) / 100) * SWEEP;
  const ticks = [];
  for (let i = 0; i <= 20; i++) {
    const a = -120 + (i / 20) * SWEEP;
    const major = i % 2 === 0;
    const [x1, y1] = pt(a, R - (major ? 13 : 8));
    const [x2, y2] = pt(a, R - 2);
    ticks.push(
      <line
        key={i}
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={
          i >= 17 ? "rgb(var(--accent) / 0.9)" : "rgb(var(--ink) / 0.45)"
        }
        strokeWidth={major ? 2 : 1}
      />
    );
    if (major) {
      const [lx, ly] = pt(a, R - 24);
      ticks.push(
        <text
          key={`l${i}`}
          x={lx}
          y={ly}
          textAnchor="middle"
          dominantBaseline="middle"
          className="fill-muted font-mono"
          fontSize="8.5"
        >
          {i / 2}
        </text>
      );
    }
  }

  return (
    <div className="relative mx-auto w-[220px]">
      <svg viewBox="0 0 220 150" className="w-full">
        <defs>
          <linearGradient id="tach-grad" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="rgb(var(--accent))" />
            <stop offset="100%" stopColor="rgb(var(--accent-2))" />
          </linearGradient>
        </defs>

        {/* dial */}
        <path
          d={arcPath(-120, 120, R)}
          fill="none"
          stroke="rgb(255 255 255 / 0.09)"
          strokeWidth="9"
          strokeLinecap="round"
        />
        {/* redline */}
        <path
          d={arcPath(-120 + 0.85 * SWEEP, 120, R)}
          fill="none"
          stroke="rgb(var(--accent) / 0.28)"
          strokeWidth="9"
          strokeLinecap="round"
        />
        {/* progress */}
        <path
          d={arcPath(-120, 120, R)}
          pathLength={100}
          fill="none"
          stroke="url(#tach-grad)"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={`${armed ? score : 0} 100`}
          style={{
            transition: "stroke-dasharray 1.7s cubic-bezier(0.25,0.6,0.25,1)",
            filter: "drop-shadow(0 0 6px rgb(var(--accent) / 0.7))",
          }}
        />
        {ticks}

        {/* needle */}
        <g
          style={{
            transform: `rotate(${needleDeg}deg)`,
            transformOrigin: `${CX}px ${CY}px`,
            transition: "transform 1.7s cubic-bezier(0.2,0.85,0.25,1.12)",
          }}
        >
          <line
            x1={CX}
            y1={CY + 10}
            x2={CX}
            y2={CY - R + 18}
            stroke="rgb(var(--ink))"
            strokeWidth="2.5"
            strokeLinecap="round"
            style={{ filter: "drop-shadow(0 0 4px rgb(var(--accent) / 0.9))" }}
          />
        </g>
        <circle cx={CX} cy={CY} r="7" fill="rgb(var(--bg))" stroke="rgb(var(--accent))" strokeWidth="2" />
      </svg>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 text-center">
        <div
          className="font-display text-[44px] font-bold leading-none text-ink"
          style={{ textShadow: "0 0 18px rgb(var(--accent) / 0.65)" }}
        >
          {displayed}
        </div>
        <div className="font-mono text-[9px] uppercase tracking-[0.3em] text-muted">
          Apex score / 100
        </div>
      </div>
    </div>
  );
}
