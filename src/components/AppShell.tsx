"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import Cockpit from "./Cockpit";
import GarageDrawer from "./GarageDrawer";
import ParticleField from "./ParticleField";
import ResultPanel from "./ResultPanel";
import TelemetryFeed, { type FeedLine } from "./TelemetryFeed";
import type { MapStageHandle } from "./MapStage";
import type { Place } from "@/lib/geocode";
import { listRides, saveRide } from "@/lib/garage";
import { cloudSave } from "@/lib/supabase";
import * as sound from "@/lib/sound";
import type {
  ProgressEvent as GenEvent,
  RideStyle,
  RouteResult,
  SavedRide,
} from "@/lib/types";

const MapStage = dynamic(() => import("./MapStage"), {
  ssr: false,
  loading: () => <div className="absolute inset-0 bg-bg" />,
});

type Phase = "idle" | "running" | "done" | "error";

const PARAMS_KEY = "apex.params.v1";

function ApexMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} fill="none">
      <path
        d="M14 46 L32 14 L50 46 L41 46 L32 29 L23 46 Z"
        stroke="currentColor"
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="46" r="4.5" fill="rgb(var(--accent-2))" />
    </svg>
  );
}

export default function AppShell() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [place, setPlace] = useState<Place | null>(null);
  const [duration, setDuration] = useState(120);
  const [style, setStyle] = useState<RideStyle>("SPORT");
  const [feed, setFeed] = useState<FeedLine[]>([]);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [result, setResult] = useState<RouteResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [garageOpen, setGarageOpen] = useState(false);
  const [garageCount, setGarageCount] = useState(0);
  const [muted, setMutedState] = useState(true);
  const [hydrated, setHydrated] = useState(false);

  const stage = useRef<MapStageHandle | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval>>();
  const feedId = useRef(0);

  // ---- persistence & theming -----------------------------------------------
  useEffect(() => {
    setMutedState(sound.isMuted());
    setGarageCount(listRides().length);
    try {
      const raw = window.localStorage.getItem(PARAMS_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (p.duration >= 45 && p.duration <= 360) setDuration(p.duration);
        if (["SPORT", "SCENIC", "CHILL"].includes(p.style)) setStyle(p.style);
        if (p.place?.lat && p.place?.lng && p.place?.label) setPlace(p.place);
      }
    } catch {
      /* corrupt params — defaults win */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.style = style;
  }, [style]);

  useEffect(() => {
    // Never write before hydration: under StrictMode the effects run twice and
    // an early write would clobber the stored params with defaults.
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        PARAMS_KEY,
        JSON.stringify({ place, duration, style })
      );
    } catch {
      /* storage unavailable */
    }
  }, [hydrated, place, duration, style]);

  // Show the start pin as soon as a place is picked.
  useEffect(() => {
    if (place) stage.current?.setStart({ lat: place.lat, lng: place.lng });
  }, [place]);

  const pushFeed = useCallback((text: string, tone: FeedLine["tone"]) => {
    setFeed((f) => [...f.slice(-40), { id: ++feedId.current, text, tone }]);
  }, []);

  // ---- generation ------------------------------------------------------------
  const launch = useCallback(async () => {
    const map = stage.current;
    if (!place || !map || phase === "running") return;

    setPhase("running");
    setResult(null);
    setErrorMsg(null);
    setFeed([]);
    setElapsedMs(0);
    sound.rev();

    map.reset();
    map.setStart({ lat: place.lat, lng: place.lng });
    map.setCinematic(true);

    const t0 = Date.now();
    clearInterval(timerRef.current);
    timerRef.current = setInterval(() => setElapsedMs(Date.now() - t0), 200);

    const ctrl = new AbortController();
    abortRef.current?.abort();
    abortRef.current = ctrl;

    let gotWinner = false;
    let gotError = false;

    const handle = (ev: GenEvent) => {
      switch (ev.type) {
        case "status":
          pushFeed(ev.message, "info");
          break;
        case "ring":
          map.showRing(ev.center, ev.radiusKm);
          pushFeed(
            `Objectif ${ev.targetKm} km — rayon de chasse ${ev.radiusKm} km.`,
            "ok"
          );
          break;
        case "pois":
          pushFeed(
            ev.count > 0
              ? `${ev.count} points d'intérêt repérés — ${ev.sample.join(", ")}…`
              : "Aucun POI dans la zone — points géométriques en secours.",
            ev.count > 0 ? "ok" : "warn"
          );
          break;
        case "candidate":
          map.addGhost(ev.geometry);
          sound.tick();
          pushFeed(
            `Candidat ${String(ev.index).padStart(2, "0")}/${ev.total} — ${ev.distanceKm} km — ${ev.score} pts${ev.fastRoads > 0.45 ? " ⚠ axes rapides" : ""}`,
            "ok"
          );
          break;
        case "winner":
          gotWinner = true;
          setResult(ev.result);
          pushFeed(
            `Boucle verrouillée : ${ev.result.distanceKm} km, score ${ev.result.score}. Tracé final…`,
            "ok"
          );
          sound.chime();
          map.reveal(ev.result, {}, () => setPhase("done"));
          break;
        case "error":
          gotError = true;
          setErrorMsg(ev.message);
          pushFeed(ev.message, "err");
          map.setCinematic(false);
          setPhase("error");
          break;
      }
    };

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ctrl.signal,
        body: JSON.stringify({
          start: { lat: place.lat, lng: place.lng },
          startName: place.label,
          durationMin: duration,
          style,
        }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? "Le serveur a refusé la demande.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            handle(JSON.parse(line) as GenEvent);
          } catch {
            /* malformed line — skip */
          }
        }
      }
      if (!gotWinner && !gotError) {
        throw new Error("Flux interrompu avant la fin de la génération.");
      }
    } catch (e) {
      if (ctrl.signal.aborted) {
        map.reset();
        map.setCinematic(false);
        setPhase("idle");
      } else if (!gotError && !gotWinner) {
        const msg = e instanceof Error ? e.message : "Erreur inattendue.";
        setErrorMsg(msg);
        pushFeed(msg, "err");
        map.setCinematic(false);
        setPhase("error");
      }
    } finally {
      clearInterval(timerRef.current);
    }
  }, [place, duration, style, phase, pushFeed]);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  useEffect(() => () => {
    abortRef.current?.abort();
    clearInterval(timerRef.current);
  }, []);

  // ---- garage ----------------------------------------------------------------
  const handleSave = useCallback(
    (name: string) => {
      if (!result) return;
      const saved = saveRide(result, name);
      setGarageCount((c) => c + 1);
      void cloudSave(saved);
    },
    [result]
  );

  const loadSaved = useCallback((s: SavedRide) => {
    setGarageOpen(false);
    setErrorMsg(null);
    setFeed([]);
    setStyle(s.ride.style);
    setResult(s.ride);
    setPlace({
      id: `saved-${s.id}`,
      label: s.ride.startName,
      lat: s.ride.start.lat,
      lng: s.ride.start.lng,
    });
    const map = stage.current;
    if (map) {
      map.reset();
      map.setStart(s.ride.start);
      map.reveal(s.ride, { instant: true }, () => {});
    }
    setPhase("done");
  }, []);

  const toggleMute = useCallback(() => {
    const next = !muted;
    sound.setMuted(next);
    setMutedState(next);
    if (!next) sound.tick();
  }, [muted]);

  const showCockpit = phase === "idle" || phase === "error";

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-bg text-ink">
      <MapStage stageRef={stage} />
      {phase === "idle" && <ParticleField />}

      {/* top bar */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start justify-between p-3 lg:p-5">
        {!showCockpit ? (
          <div className="glass pointer-events-auto flex items-center gap-2.5 rounded-2xl px-4 py-2.5">
            <ApexMark className="h-5 w-5 text-accent" />
            <span className="font-display text-sm font-bold uppercase tracking-[0.3em]">
              Apex
            </span>
          </div>
        ) : (
          <div />
        )}
        <div className="pointer-events-auto flex gap-2">
          <button
            onClick={toggleMute}
            title={muted ? "Activer le son" : "Couper le son"}
            className="glass grid h-11 w-11 place-items-center rounded-2xl text-muted transition hover:text-accent"
          >
            {muted ? (
              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 5 6 9H2v6h4l5 4V5Z" />
                <path d="m23 9-6 6M17 9l6 6" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 5 6 9H2v6h4l5 4V5Z" />
                <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a9 9 0 0 1 0 14" />
              </svg>
            )}
          </button>
          <button
            onClick={() => setGarageOpen(true)}
            title="Ouvrir le garage"
            className="glass pointer-events-auto relative flex h-11 items-center gap-2 rounded-2xl px-4 text-muted transition hover:text-accent"
          >
            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 21V8l9-5 9 5v13" />
              <path d="M7 21v-8h10v8M7 17h10" />
            </svg>
            <span className="hidden font-mono text-[10px] uppercase tracking-[0.2em] sm:inline">
              Garage
            </span>
            {garageCount > 0 && (
              <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 font-mono text-[10px] font-bold text-white shadow-glow-sm">
                {garageCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* cockpit */}
      {showCockpit && (
        <div className="absolute inset-x-0 bottom-0 z-20 mx-auto w-full max-w-[470px] px-2.5 pb-2.5 lg:inset-x-auto lg:left-6 lg:top-1/2 lg:w-[440px] lg:-translate-y-1/2 lg:px-0 lg:pb-0">
          <Cockpit
            place={place}
            onPlace={setPlace}
            duration={duration}
            onDuration={setDuration}
            style={style}
            onStyle={setStyle}
            onLaunch={launch}
            errorMsg={phase === "error" ? errorMsg : null}
          />
        </div>
      )}

      {/* telemetry */}
      {feed.length > 0 && (phase === "running" || phase === "error") && (
        <div
          className={`absolute bottom-3 left-3 z-20 lg:bottom-6 lg:left-6 ${
            phase === "error" ? "hidden lg:block" : ""
          }`}
        >
          <TelemetryFeed
            lines={feed}
            elapsedMs={elapsedMs}
            running={phase === "running"}
            onCancel={cancel}
          />
        </div>
      )}

      {/* result */}
      {phase === "done" && result && (
        <aside className="absolute inset-x-0 bottom-0 z-20 max-h-[72dvh] p-2.5 lg:inset-x-auto lg:inset-y-0 lg:right-0 lg:flex lg:max-h-none lg:w-[490px] lg:items-stretch lg:p-6">
          <ResultPanel
            ride={result}
            onSave={handleSave}
            onRelaunch={launch}
            onModify={() => setPhase("idle")}
          />
        </aside>
      )}

      <GarageDrawer
        open={garageOpen}
        onClose={() => setGarageOpen(false)}
        onLoad={loadSaved}
        onCountChange={setGarageCount}
      />
    </div>
  );
}
