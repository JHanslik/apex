"use client";

import AddressInput from "./AddressInput";
import type { Place } from "@/lib/geocode";
import { AVG_SPEED, type RideStyle } from "@/lib/types";

const QUICK_STARTS: { label: string; lat: number; lng: number }[] = [
  { label: "Rambouillet", lat: 48.6436, lng: 1.8298 },
  { label: "Chevreuse", lat: 48.7063, lng: 2.0379 },
  { label: "Fontainebleau", lat: 48.4042, lng: 2.7016 },
];

const STYLE_CARDS: {
  id: RideStyle;
  label: string;
  blurb: string;
  icon: React.ReactNode;
}[] = [
  {
    id: "SPORT",
    label: "Sport",
    blurb: "Virages serrés, rythme",
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
        <path d="M13 2 5 13h6l-2 9 8-12h-6l2-8Z" />
      </svg>
    ),
  },
  {
    id: "SCENIC",
    label: "Scenic",
    blurb: "Panoramas, patrimoine",
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
        <path d="m3 19 6-10 4 6 3-4 5 8H3Z" />
        <circle cx="17" cy="6" r="2" />
      </svg>
    ),
  },
  {
    id: "CHILL",
    label: "Chill",
    blurb: "Tranquille, peu de trafic",
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
        <path d="M4 14c3 0 3-2 6-2s3 2 6 2 3-2 4-2" />
        <path d="M4 19c3 0 3-2 6-2s3 2 6 2 3-2 4-2" />
        <path d="M12 3v4M9 5.5 12 8l3-2.5" />
      </svg>
    ),
  },
];

function fmtDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
}

export default function Cockpit({
  place,
  onPlace,
  duration,
  onDuration,
  style,
  onStyle,
  onLaunch,
  errorMsg,
}: {
  place: Place | null;
  onPlace: (p: Place | null) => void;
  duration: number;
  onDuration: (m: number) => void;
  style: RideStyle;
  onStyle: (s: RideStyle) => void;
  onLaunch: () => void;
  errorMsg?: string | null;
}) {
  const targetKm = Math.round(AVG_SPEED[style] * (duration / 60));
  const fillPct = ((duration - 45) / (360 - 45)) * 100;

  return (
    <div className="accent-edge glass anim-fade-up max-h-[86dvh] overflow-y-auto rounded-3xl p-5 lg:p-6">
      {/* hero wordmark */}
      <div className="mb-5">
        <div className="flex items-center gap-3">
          <svg viewBox="0 0 64 64" className="h-10 w-10 text-accent" fill="none">
            <path d="M14 46 L32 14 L50 46 L41 46 L32 29 L23 46 Z" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" />
            <circle cx="32" cy="46" r="4" fill="rgb(var(--accent-2))" />
          </svg>
          <div>
            <h1
              className="font-display text-4xl font-bold uppercase leading-none tracking-[0.22em] text-ink"
              style={{ textShadow: "0 0 26px rgb(var(--accent) / 0.55)" }}
            >
              Apex
            </h1>
            <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.32em] text-muted">
              Générateur de boucles moto
            </p>
          </div>
        </div>
        <p className="mt-4 text-[13px] leading-relaxed text-muted">
          Un départ, une durée, un style — l&apos;algo trace{" "}
          <span className="text-ink">12 boucles candidates</span> sur de vraies
          routes, les score au virage près, et garde la meilleure.
        </p>
      </div>

      {errorMsg && (
        <div className="mb-4 rounded-xl border border-accent/40 bg-accent/10 px-4 py-3 text-[12px] text-ink">
          ⚠ {errorMsg}
        </div>
      )}

      {/* départ */}
      <section className="mb-5">
        <label className="mb-2 block font-mono text-[10px] uppercase tracking-[0.25em] text-muted">
          01 · Départ
        </label>
        <AddressInput value={place} onSelect={onPlace} />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {QUICK_STARTS.map((q) => (
            <button
              key={q.label}
              onClick={() =>
                onPlace({ id: `quick-${q.label}`, label: q.label, lat: q.lat, lng: q.lng })
              }
              className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-[11px] text-muted transition hover:border-accent/50 hover:text-ink"
            >
              {q.label}
            </button>
          ))}
        </div>
      </section>

      {/* durée */}
      <section className="mb-5">
        <div className="mb-2 flex items-baseline justify-between">
          <label className="font-mono text-[10px] uppercase tracking-[0.25em] text-muted">
            02 · Durée
          </label>
          <div className="text-right">
            <span className="font-display text-xl font-semibold text-ink">
              {fmtDuration(duration)}
            </span>
            <span className="ml-2 font-mono text-[11px] text-accent">
              ≈ {targetKm} km
            </span>
          </div>
        </div>
        <input
          type="range"
          min={45}
          max={360}
          step={15}
          value={duration}
          onChange={(e) => onDuration(Number(e.target.value))}
          style={{ "--fill": `${fillPct}%` } as React.CSSProperties}
        />
        <div className="mt-1 flex gap-1.5">
          {[60, 120, 180, 240].map((m) => (
            <button
              key={m}
              onClick={() => onDuration(m)}
              className={`rounded-md px-2.5 py-1 font-mono text-[10px] transition ${
                duration === m
                  ? "bg-accent/20 text-ink"
                  : "text-muted hover:text-ink"
              }`}
            >
              {m / 60}h
            </button>
          ))}
        </div>
      </section>

      {/* style */}
      <section className="mb-6">
        <label className="mb-2 block font-mono text-[10px] uppercase tracking-[0.25em] text-muted">
          03 · Style de ride
        </label>
        <div className="grid grid-cols-3 gap-2">
          {STYLE_CARDS.map((c) => {
            const active = style === c.id;
            return (
              <button
                key={c.id}
                onClick={() => onStyle(c.id)}
                className={`group rounded-xl border p-3 text-left transition-all duration-300 ${
                  active
                    ? "border-accent/70 bg-accent/10 shadow-glow-sm"
                    : "border-white/10 bg-white/[0.03] hover:border-white/25"
                }`}
              >
                <div className={active ? "text-accent" : "text-muted group-hover:text-ink"}>
                  {c.icon}
                </div>
                <div className="mt-2 font-display text-[13px] font-semibold uppercase tracking-wider text-ink">
                  {c.label}
                </div>
                <div className="mt-0.5 text-[9.5px] leading-tight text-muted">
                  {c.blurb}
                </div>
                <div className="mt-1.5 font-mono text-[9px] text-accent/90">
                  Ø {AVG_SPEED[c.id]} km/h
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <button
        onClick={onLaunch}
        disabled={!place}
        className={`btn-launch w-full rounded-2xl py-4 font-display text-[15px] font-bold uppercase tracking-[0.2em] transition-all duration-300 ${
          place
            ? "bg-gradient-to-r from-accent to-accent2 text-white shadow-glow hover:brightness-110 active:scale-[0.99]"
            : "cursor-not-allowed bg-white/[0.06] text-muted"
        }`}
      >
        {place ? "Lancer la génération ▸" : "Choisis un départ"}
      </button>

      <p className="mt-4 text-center font-mono text-[9px] uppercase tracking-[0.22em] text-muted/70">
        OSM · OSRM · Overpass · Photon — 100% open data
      </p>
    </div>
  );
}
