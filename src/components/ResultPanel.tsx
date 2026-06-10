"use client";

import { useMemo, useState } from "react";
import TachGauge from "./TachGauge";
import { downloadGpx } from "@/lib/gpx";
import { googleMapsUrl, wazeLegs } from "@/lib/exportLinks";
import type { RouteResult } from "@/lib/types";

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

const STYLE_LABEL: Record<RouteResult["style"], string> = {
  SPORT: "Sport",
  SCENIC: "Scenic",
  CHILL: "Chill",
};

function fmtH(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h}h${String(m).padStart(2, "0")}` : `${m} min`;
}

function Bar({ label, value }: { label: string; value: number }) {
  const pct = Math.round(clamp01(value) * 100);
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between">
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted">
          {label}
        </span>
        <span className="font-mono text-[11px] tabular-nums text-ink">{pct}%</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-gradient-to-r from-accent to-accent2 transition-[width] duration-1000 ease-out"
          style={{ width: `${pct}%`, boxShadow: "0 0 8px rgb(var(--accent) / 0.7)" }}
        />
      </div>
    </div>
  );
}

function Stat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
      <div className="font-mono text-[9px] uppercase tracking-[0.2em] text-muted">
        {label}
      </div>
      <div className="mt-0.5 font-display text-lg font-semibold text-ink">
        {value}
        {unit && <span className="ml-1 text-[11px] font-normal text-muted">{unit}</span>}
      </div>
    </div>
  );
}

export default function ResultPanel({
  ride,
  onSave,
  onRelaunch,
  onModify,
}: {
  ride: RouteResult;
  onSave: (name: string) => void;
  onRelaunch: () => void;
  onModify: () => void;
}) {
  const defaultName = `Boucle ${STYLE_LABEL[ride.style]} — ${ride.startName.split(",")[0]}`;
  const [name, setName] = useState(defaultName);
  const [savedFlash, setSavedFlash] = useState(false);
  const [wazeOpen, setWazeOpen] = useState(false);

  const fastRoads = ride.breakdown.highwayFraction + ride.breakdown.mainRoadFraction;
  const smallRoads = clamp01(1 - fastRoads * 1.35);
  const distanceMatch = ride.targetKm
    ? clamp01(1 - Math.abs(ride.distanceKm - ride.targetKm) / ride.targetKm)
    : null;

  const legs = useMemo(() => wazeLegs(ride), [ride]);

  function save() {
    onSave(name);
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 2200);
  }

  return (
    <div className="glass anim-slide-right flex max-h-full flex-col overflow-hidden rounded-3xl">
      {/* header */}
      <div className="border-b border-white/10 px-5 py-4">
        <div className="flex items-center justify-between gap-3">
          <span className="rounded-full border border-accent/50 bg-accent/15 px-3 py-0.5 font-mono text-[10px] uppercase tracking-[0.2em] text-ink">
            {STYLE_LABEL[ride.style]}
          </span>
          <div className="flex gap-1.5">
            <button
              onClick={onRelaunch}
              title="Régénérer avec les mêmes réglages"
              className="rounded-lg border border-white/15 px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider text-muted transition hover:border-accent hover:text-ink"
            >
              ↻ Relancer
            </button>
            <button
              onClick={onModify}
              className="rounded-lg border border-white/15 px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider text-muted transition hover:border-accent hover:text-ink"
            >
              Modifier
            </button>
          </div>
        </div>
        <h2 className="mt-3 font-display text-xl font-bold leading-tight text-ink">
          {ride.startName.split(",")[0]}
          <span className="text-muted"> · boucle générée</span>
        </h2>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
        <TachGauge score={ride.score} />

        <div className="grid grid-cols-2 gap-2">
          <Stat label="Distance" value={String(ride.distanceKm)} unit="km" />
          <Stat label="Durée est." value={fmtH(ride.durationMin)} />
          <Stat
            label="Virages"
            value={String(Math.round(ride.breakdown.turnsPerKm))}
            unit="°/km"
          />
          <Stat
            label="Petites routes"
            value={String(Math.round((1 - fastRoads) * 100))}
            unit="%"
          />
        </div>

        <div className="space-y-3">
          <Bar label="Twistiness" value={ride.breakdown.twistiness} />
          <Bar label="Évitement axes rapides" value={smallRoads} />
          {distanceMatch !== null && (
            <Bar label="Calibrage distance" value={distanceMatch} />
          )}
        </div>

        {/* waypoints */}
        <div>
          <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.25em] text-muted">
            Itinéraire
          </div>
          <ol className="space-y-1.5">
            <li className="flex items-center gap-2.5 text-[12.5px] text-ink">
              <span className="grid h-5 w-5 shrink-0 place-items-center rounded-md bg-accent font-mono text-[10px] font-bold text-white">
                ⌂
              </span>
              {ride.startName.split(",").slice(0, 2).join(",")}
            </li>
            {ride.waypoints.map((w, i) => (
              <li key={i} className="flex items-center gap-2.5 text-[12.5px] text-muted">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-md border border-accent/60 font-mono text-[10px] font-bold text-accent">
                  {i + 1}
                </span>
                {w.name ?? "Point de passage"}
              </li>
            ))}
            <li className="flex items-center gap-2.5 text-[12.5px] text-muted">
              <span className="grid h-5 w-5 shrink-0 place-items-center rounded-md bg-accent/20 font-mono text-[10px] font-bold text-accent">
                ⌂
              </span>
              Retour au départ
            </li>
          </ol>
        </div>

        {/* exports */}
        <div>
          <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.25em] text-muted">
            Exporter
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              onClick={() => downloadGpx(ride, name)}
              className="rounded-xl border border-white/12 bg-white/[0.04] px-2 py-2.5 text-center transition hover:border-accent/60 hover:bg-accent/10"
            >
              <div className="font-display text-[12px] font-semibold text-ink">GPX</div>
              <div className="font-mono text-[8.5px] uppercase text-muted">GPS moto</div>
            </button>
            <a
              href={googleMapsUrl(ride)}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-xl border border-white/12 bg-white/[0.04] px-2 py-2.5 text-center transition hover:border-accent/60 hover:bg-accent/10"
            >
              <div className="font-display text-[12px] font-semibold text-ink">Maps</div>
              <div className="font-mono text-[8.5px] uppercase text-muted">Google</div>
            </a>
            <button
              onClick={() => setWazeOpen((o) => !o)}
              className={`rounded-xl border px-2 py-2.5 text-center transition ${
                wazeOpen
                  ? "border-accent/70 bg-accent/10"
                  : "border-white/12 bg-white/[0.04] hover:border-accent/60 hover:bg-accent/10"
              }`}
            >
              <div className="font-display text-[12px] font-semibold text-ink">Waze</div>
              <div className="font-mono text-[8.5px] uppercase text-muted">
                {legs.length} étapes
              </div>
            </button>
          </div>
          {wazeOpen && (
            <div className="mt-2 space-y-1 rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
              <p className="px-1 pb-1 text-[10.5px] leading-snug text-muted">
                Waze n&apos;accepte qu&apos;une destination par lien — ouvre chaque
                étape à la suite :
              </p>
              {legs.map((leg) => (
                <a
                  key={leg.index}
                  href={leg.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11.5px] text-muted transition hover:bg-accent/10 hover:text-ink"
                >
                  <span className="font-mono text-[10px] text-accent">{leg.index}.</span>
                  <span className="truncate">{leg.toLabel}</span>
                  <span className="ml-auto shrink-0 text-accent">→</span>
                </a>
              ))}
            </div>
          )}
        </div>

        {/* save */}
        <div>
          <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.25em] text-muted">
            Garage
          </div>
          <div className="flex gap-2">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-[13px] text-ink outline-none transition focus:border-accent/60"
            />
            <button
              onClick={save}
              className={`shrink-0 rounded-xl px-4 font-display text-[12px] font-semibold uppercase tracking-wider transition ${
                savedFlash
                  ? "bg-accent/20 text-ink"
                  : "bg-gradient-to-r from-accent to-accent2 text-white hover:brightness-110"
              }`}
            >
              {savedFlash ? "✓ Garé" : "Garer"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
