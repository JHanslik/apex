"use client";

import { useEffect, useState } from "react";
import { listRides, removeRide } from "@/lib/garage";
import { cloudList, cloudRemove, isSupabaseConfigured } from "@/lib/supabase";
import type { SavedRide } from "@/lib/types";

const STYLE_DOT: Record<string, string> = {
  SPORT: "#ff2d55",
  SCENIC: "#ffaa33",
  CHILL: "#2ee6c8",
};

export default function GarageDrawer({
  open,
  onClose,
  onLoad,
  onCountChange,
}: {
  open: boolean;
  onClose: () => void;
  onLoad: (r: SavedRide) => void;
  onCountChange: (n: number) => void;
}) {
  const [rides, setRides] = useState<SavedRide[]>([]);

  useEffect(() => {
    if (!open) return;
    const local = listRides();
    setRides(local);
    if (isSupabaseConfigured) {
      void cloudList().then((cloud) => {
        const ids = new Set(local.map((r) => r.id));
        const merged = [...local, ...cloud.filter((r) => !ids.has(r.id))].sort(
          (a, b) => b.savedAt.localeCompare(a.savedAt)
        );
        setRides(merged);
        onCountChange(merged.length);
      });
    } else {
      onCountChange(local.length);
    }
  }, [open, onCountChange]);

  function del(id: string) {
    removeRide(id);
    void cloudRemove(id);
    const next = rides.filter((r) => r.id !== id);
    setRides(next);
    onCountChange(next.length);
  }

  if (!open) return null;

  return (
    <div className="absolute inset-0 z-40">
      <button
        aria-label="Fermer le garage"
        onClick={onClose}
        className="absolute inset-0 bg-black/55 backdrop-blur-[2px]"
      />
      <aside className="glass absolute bottom-0 right-0 top-0 flex w-full max-w-[400px] flex-col rounded-l-3xl anim-slide-right">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <h2 className="font-display text-lg font-bold uppercase tracking-[0.18em] text-ink">
              Garage
            </h2>
            <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-muted">
              {isSupabaseConfigured ? "Synchro cloud active" : "Stockage local"}
            </p>
          </div>
          <button
            onClick={onClose}
            className="grid h-9 w-9 place-items-center rounded-xl border border-white/15 text-muted transition hover:border-accent hover:text-ink"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto p-4">
          {rides.length === 0 && (
            <div className="px-4 py-12 text-center">
              <div className="text-3xl">🏍️</div>
              <p className="mt-3 text-[13px] text-muted">
                Garage vide. Génère une boucle et gare-la ici.
              </p>
            </div>
          )}
          {rides.map((r) => (
            <div
              key={r.id}
              className="group rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 transition hover:border-white/25"
            >
              <div className="flex items-center gap-2">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{
                    background: STYLE_DOT[r.ride.style] ?? "#fff",
                    boxShadow: `0 0 8px ${STYLE_DOT[r.ride.style] ?? "#fff"}`,
                  }}
                />
                <span className="truncate text-[13.5px] font-medium text-ink">
                  {r.name}
                </span>
                <span className="ml-auto shrink-0 font-mono text-[10px] text-muted">
                  {new Date(r.savedAt).toLocaleDateString("fr-FR")}
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-3 font-mono text-[10.5px] text-muted">
                <span>{r.ride.distanceKm} km</span>
                <span>·</span>
                <span>score {r.ride.score}</span>
                <span>·</span>
                <span className="truncate">{r.ride.startName.split(",")[0]}</span>
              </div>
              <div className="mt-2.5 flex gap-1.5">
                <button
                  onClick={() => onLoad(r)}
                  className="flex-1 rounded-lg bg-gradient-to-r from-accent to-accent2 py-1.5 font-display text-[11px] font-semibold uppercase tracking-wider text-white transition hover:brightness-110"
                >
                  Charger
                </button>
                <button
                  onClick={() => del(r.id)}
                  title="Supprimer"
                  className="rounded-lg border border-white/15 px-3 text-[12px] text-muted transition hover:border-accent hover:text-accent"
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
