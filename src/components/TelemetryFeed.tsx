"use client";

import { useEffect, useRef } from "react";

export interface FeedLine {
  id: number;
  text: string;
  tone: "info" | "ok" | "warn" | "err";
}

const TONE_CLASS: Record<FeedLine["tone"], string> = {
  info: "text-muted",
  ok: "text-ink",
  warn: "text-accent2",
  err: "text-accent",
};

function fmtElapsed(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** Live mono log of the generation, cockpit-style. */
export default function TelemetryFeed({
  lines,
  elapsedMs,
  running,
  onCancel,
}: {
  lines: FeedLine[];
  elapsedMs: number;
  running: boolean;
  onCancel: () => void;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight });
  }, [lines]);

  return (
    <div className="glass anim-fade-up w-[min(92vw,460px)] rounded-2xl">
      <div className="flex items-center gap-3 border-b border-white/10 px-4 py-2.5">
        <span className="relative flex h-2 w-2">
          {running && (
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />
          )}
          <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
        </span>
        <span className="font-display text-[11px] font-semibold uppercase tracking-[0.25em] text-ink">
          Télémétrie
        </span>
        <span className="ml-auto font-mono text-[11px] tabular-nums text-muted">
          T+{fmtElapsed(elapsedMs)}
        </span>
        {running && (
          <button
            onClick={onCancel}
            className="rounded-md border border-white/15 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted transition hover:border-accent hover:text-accent"
          >
            Stop
          </button>
        )}
      </div>
      <div
        ref={bodyRef}
        className="max-h-[164px] space-y-1 overflow-y-auto px-4 py-3 font-mono text-[11px] leading-relaxed"
      >
        {lines.map((l) => (
          <div key={l.id} className={`feed-line ${TONE_CLASS[l.tone]}`}>
            <span className="mr-2 select-none text-accent/70">▸</span>
            {l.text}
          </div>
        ))}
        {running && (
          <div className="anim-blink select-none text-accent">▍</div>
        )}
      </div>
    </div>
  );
}
