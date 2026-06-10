"use client";

import { useEffect, useMemo, useRef, type MutableRefObject } from "react";
import type {
  Circle,
  LatLng as LLatLng,
  LayerGroup,
  Map as LeafletMap,
  Marker,
  Polyline,
} from "leaflet";
import { decimate } from "@/lib/geo";
import type { LatLng, RouteResult } from "@/lib/types";

export interface MapStageHandle {
  setStart(p: LatLng): void;
  showRing(center: LatLng, radiusKm: number): void;
  addGhost(geometry: [number, number][]): void;
  reveal(ride: RouteResult, opts: { instant?: boolean }, onDone: () => void): void;
  setCinematic(on: boolean): void;
  reset(): void;
}

type L = typeof import("leaflet");

/** Compose a concrete CSS color from the active accent triplet ("255 45 85"). */
function accent(alpha = 1): string {
  const triplet = getComputedStyle(document.documentElement)
    .getPropertyValue("--accent")
    .trim()
    .split(/\s+/)
    .join(",");
  return `rgba(${triplet},${alpha})`;
}

/**
 * `stageRef` instead of a forwarded ref: this component is loaded through
 * next/dynamic (ssr: false), which does not forward refs.
 */
export default function MapStage({
  stageRef,
}: {
  stageRef: MutableRefObject<MapStageHandle | null>;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);

  const LRef = useRef<L | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const readyQueue = useRef<(() => void)[]>([]);

  const startMarker = useRef<Marker | null>(null);
  const ring = useRef<Circle | null>(null);
  const ghosts = useRef<LayerGroup | null>(null);
  const winnerLine = useRef<Polyline | null>(null);
  const glowLine = useRef<Polyline | null>(null);
  const wpGroup = useRef<LayerGroup | null>(null);
  const comet = useRef<Marker | null>(null);
  const trail = useRef<Polyline | null>(null);

  const rafId = useRef<number>(0);
  const timers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const resizeObs = useRef<ResizeObserver | null>(null);

  const later = (fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timers.current.delete(id);
      fn();
    }, ms);
    timers.current.add(id);
  };

  const withMap = (fn: (l: L, map: LeafletMap) => void) => {
    if (LRef.current && mapRef.current) fn(LRef.current, mapRef.current);
    else readyQueue.current.push(() => fn(LRef.current!, mapRef.current!));
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const leaflet = (await import("leaflet")).default;
      if (cancelled || !containerRef.current) return;

      const map = leaflet.map(containerRef.current, {
        center: [46.9, 2.6],
        zoom: 6,
        zoomControl: false,
        attributionControl: true,
        zoomSnap: 0.25,
      });
      leaflet
        .tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
          attribution: "&copy; OpenStreetMap &copy; CARTO",
          subdomains: "abcd",
          maxZoom: 19,
        })
        .addTo(map);

      LRef.current = leaflet;
      mapRef.current = map;
      ghosts.current = leaflet.layerGroup().addTo(map);
      wpGroup.current = leaflet.layerGroup().addTo(map);

      // Leaflet's own window-resize hook can miss container changes
      // (CSS breakpoints, devtools emulation) — observe the element itself.
      resizeObs.current = new ResizeObserver(() => map.invalidateSize());
      resizeObs.current.observe(containerRef.current);

      readyQueue.current.forEach((fn) => fn());
      readyQueue.current = [];
    })();

    const timersAtMount = timers.current;
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId.current);
      timersAtMount.forEach(clearTimeout);
      timersAtMount.clear();
      resizeObs.current?.disconnect();
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  function stopComet() {
    cancelAnimationFrame(rafId.current);
    comet.current?.remove();
    trail.current?.remove();
    comet.current = null;
    trail.current = null;
  }

  function clearRide() {
    stopComet();
    timers.current.forEach(clearTimeout);
    timers.current.clear();
    ghosts.current?.clearLayers();
    wpGroup.current?.clearLayers();
    ring.current?.remove();
    winnerLine.current?.remove();
    glowLine.current?.remove();
    ring.current = winnerLine.current = glowLine.current = null;
  }

  function startComet(l: L, map: LeafletMap, pts: LLatLng[]) {
    const cum: number[] = [0];
    for (let i = 1; i < pts.length; i++) {
      cum.push(cum[i - 1] + map.distance(pts[i - 1], pts[i]));
    }
    const total = cum[cum.length - 1];
    if (total <= 0) return;
    const loopMs = Math.min(42000, Math.max(22000, total * 0.28));

    trail.current = l
      .polyline([], {
        color: accent(0.9),
        weight: 3,
        opacity: 0.5,
        interactive: false,
        lineCap: "round",
      })
      .addTo(map);
    comet.current = l
      .marker(pts[0], {
        icon: l.divIcon({ className: "", html: '<div class="comet-dot"></div>', iconSize: [14, 14], iconAnchor: [7, 7] }),
        interactive: false,
        zIndexOffset: 1200,
      })
      .addTo(map);

    const t0 = performance.now();
    let seg = 0;
    let prevD = 0;
    const trailPts: LLatLng[] = [];

    const frame = (now: number) => {
      const d = (((now - t0) % loopMs) / loopMs) * total;
      if (d < prevD) {
        seg = 0;
        trailPts.length = 0; // wrapped — don't draw a chord across the loop
      }
      prevD = d;
      while (seg < cum.length - 2 && cum[seg + 1] < d) seg++;
      const span = cum[seg + 1] - cum[seg] || 1;
      const t = (d - cum[seg]) / span;
      const lat = pts[seg].lat + (pts[seg + 1].lat - pts[seg].lat) * t;
      const lng = pts[seg].lng + (pts[seg + 1].lng - pts[seg].lng) * t;
      const pos = l.latLng(lat, lng);
      comet.current?.setLatLng(pos);
      trailPts.push(pos);
      if (trailPts.length > 26) trailPts.shift();
      trail.current?.setLatLngs(trailPts);
      rafId.current = requestAnimationFrame(frame);
    };
    rafId.current = requestAnimationFrame(frame);
  }

  // Methods only touch refs, so building the API once is safe.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const api = useMemo<MapStageHandle>(() => ({
    setStart(p) {
      withMap((l, map) => {
        startMarker.current?.remove();
        startMarker.current = l
          .marker([p.lat, p.lng], {
            icon: l.divIcon({ className: "", html: '<div class="start-pin"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }),
            interactive: false,
            zIndexOffset: 1100,
          })
          .addTo(map);
        map.flyTo([p.lat, p.lng], 10.5, { duration: 1.2 });
      });
    },

    showRing(center, radiusKm) {
      withMap((l, map) => {
        ring.current?.remove();
        ring.current = l
          .circle([center.lat, center.lng], {
            radius: radiusKm * 1000,
            color: accent(0.9),
            weight: 1.6,
            fill: true,
            fillColor: accent(1),
            fillOpacity: 0.03,
            dashArray: "8 14",
            className: "search-ring",
            interactive: false,
          })
          .addTo(map);
        map.flyToBounds(ring.current.getBounds().pad(0.35), { duration: 1.4 });
      });
    },

    addGhost(geometry) {
      withMap((l, map) => {
        if (!ghosts.current) return;
        const line = l.polyline(
          geometry.map(([lng, lat]) => [lat, lng] as [number, number]),
          {
            color: "#8fa3ff",
            weight: 2,
            opacity: 0.5,
            interactive: false,
            className: "ghost-line",
          }
        );
        ghosts.current.addLayer(line);
        later(() => line.setStyle({ opacity: 0.16 }), 450);
      });
    },

    reveal(ride, opts, onDone) {
      withMap((l, map) => {
        const instant = Boolean(opts.instant);
        ring.current?.remove();
        ring.current = null;
        ghosts.current?.eachLayer((layer) => {
          (layer as Polyline).setStyle({ opacity: 0.05 });
        });

        const latlngs = decimate(ride.geometry, 1400).map(
          ([lng, lat]) => l.latLng(lat, lng)
        );

        winnerLine.current?.remove();
        glowLine.current?.remove();
        winnerLine.current = l
          .polyline(latlngs, {
            color: accent(1),
            weight: 4,
            opacity: 1,
            lineCap: "round",
            lineJoin: "round",
            className: "route-main",
            interactive: false,
          })
          .addTo(map);

        const desktop = window.innerWidth >= 1024;
        const flyS = instant ? 0.6 : 1.25;
        map.flyToBounds(winnerLine.current.getBounds(), {
          paddingTopLeft: [70, 90],
          paddingBottomRight: desktop ? [490, 110] : [70, 340],
          duration: flyS,
        });

        later(() => {
          const el = winnerLine.current?.getElement() as
            | SVGPathElement
            | undefined;
          const drawMs = instant ? 700 : 2400;

          if (el && typeof el.getTotalLength === "function") {
            const len = el.getTotalLength();
            el.style.strokeDasharray = `${len} ${len}`;
            el.style.strokeDashoffset = `${len}`;
            el.getBoundingClientRect(); // flush so the transition actually runs
            el.style.transition = `stroke-dashoffset ${drawMs}ms cubic-bezier(0.3,0,0.25,1)`;
            el.style.strokeDashoffset = "0";
          }

          later(() => {
            if (el) {
              el.style.transition = "";
              el.style.strokeDasharray = "";
              el.style.strokeDashoffset = "";
            }
            glowLine.current = l
              .polyline(latlngs, {
                color: accent(1),
                weight: 11,
                opacity: 0.3,
                interactive: false,
                className: "route-glow",
                lineCap: "round",
              })
              .addTo(map);
            winnerLine.current?.bringToFront();

            wpGroup.current?.clearLayers();
            ride.waypoints.forEach((w, i) => {
              const m = l.marker([w.lat, w.lng], {
                icon: l.divIcon({
                  className: "",
                  html: `<div class="wp-badge"><span>${i + 1}</span></div>`,
                  iconSize: [22, 22],
                  iconAnchor: [11, 11],
                }),
                title: w.name ?? `Point ${i + 1}`,
                interactive: true,
              });
              wpGroup.current?.addLayer(m);
            });

            tiltRef.current?.setAttribute("data-tilt", "off");
            startComet(l, map, latlngs);
            onDone();
          }, drawMs + 150);
        }, flyS * 1000 + 200);
      });
    },

    setCinematic(on) {
      tiltRef.current?.setAttribute("data-tilt", on ? "on" : "off");
    },

    reset() {
      clearRide();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);

  useEffect(() => {
    stageRef.current = api;
    return () => {
      stageRef.current = null;
    };
  }, [api, stageRef]);

  return (
    <div className="absolute inset-0 overflow-hidden [perspective:1300px]">
      <div
        ref={tiltRef}
        data-tilt="off"
        className="map-tilt absolute -inset-[7%] data-[tilt=on]:pointer-events-none"
      >
        <div ref={containerRef} className="h-full w-full" />
      </div>
      <div className="vignette absolute inset-0 z-[500]" />
    </div>
  );
}
