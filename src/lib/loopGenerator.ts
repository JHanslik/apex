import { bearing, decimate, destinationPoint, haversine } from "./geo";
import { osrmRoute, osrmTable } from "./osrm";
import { fetchPois, type Poi } from "./pois";
import { scoreRoute } from "./scoring";
import {
  AVG_SPEED,
  type LatLng,
  type ProgressEvent,
  type RideStyle,
  type RouteResult,
  type Waypoint,
} from "./types";

export type ProgressEmitter = (e: ProgressEvent) => void;

/** Circumradius (km) so an N-point polygon ≈ targetKm once snapped to roads. */
function ringRadiusKm(targetKm: number, points: number): number {
  const detour = 1.35; // roads aren't straight lines
  const perimeterFactor = points === 3 ? 3 * Math.sqrt(3) : 4 * Math.SQRT2;
  return targetKm / (detour * perimeterFactor);
}

/** Run `fn` over `items` with bounded concurrency (keeps the OSRM demo happy). */
async function runPool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const i = cursor++;
      results[i] = await fn(items[i]);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, worker)
  );
  return results;
}

/**
 * Build one candidate's waypoints by splitting the compass into `sectors` and
 * picking, per sector, the best POI near the target ring distance. Sectors with
 * no POI fall back to a geometric point so the loop stays balanced.
 */
function buildWaypoints(
  start: LatLng,
  pool: Poi[],
  ringKm: number,
  sectors: number,
  rotationDeg: number
): Waypoint[] {
  const out: Waypoint[] = [];
  const used = new Set<number>();
  const half = 360 / sectors / 2;

  for (let k = 0; k < sectors; k++) {
    const sectorCenter = (rotationDeg + (360 / sectors) * k) % 360;

    let bestIdx = -1;
    let bestScore = Infinity;
    for (let i = 0; i < pool.length; i++) {
      if (used.has(i)) continue;
      const p = pool[i];
      let db = Math.abs(((bearing(start, p) - sectorCenter + 540) % 360) - 180);
      if (db > half + 8) continue; // outside this sector
      const distKm = haversine(start, p) / 1000;
      if (distKm < ringKm * 0.5 || distKm > ringKm * 1.15) continue; // tighter ring → more rural
      const ringErr = Math.abs(distKm - ringKm) / ringKm;
      const score = (db / half) * 0.5 + ringErr;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    if (bestIdx >= 0) {
      used.add(bestIdx);
      const p = pool[bestIdx];
      out.push({ lat: p.lat, lng: p.lng, name: p.name });
    } else {
      const angle = sectorCenter + (Math.random() - 0.5) * half;
      const dist = ringKm * 1000 * (0.9 + Math.random() * 0.25);
      const pt = destinationPoint(start, angle, dist);
      out.push({ lat: pt.lat, lng: pt.lng });
    }
  }
  return out;
}

interface CandidateSpec {
  points: number;
  waypoints: Waypoint[];
}

/**
 * Pre-rank candidates with ONE osrm `table` call instead of routing all of them:
 * sum the road distances of each loop's legs (start → B → C → … → start) from
 * the distance matrix, drop unroutable loops, and keep the `keep` closest to the
 * target distance. Falls back to the full list if the table call fails.
 */
async function tablePrefilter(
  start: LatLng,
  candidates: CandidateSpec[],
  targetKm: number,
  keep: number
): Promise<CandidateSpec[]> {
  const keyOf = (p: LatLng) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
  const index = new Map<string, number>();
  const points: LatLng[] = [];
  const idxOf = (p: LatLng): number => {
    const k = keyOf(p);
    let i = index.get(k);
    if (i === undefined) {
      i = points.length;
      index.set(k, i);
      points.push(p);
    }
    return i;
  };

  idxOf(start); // index 0
  const legIdx = candidates.map((c) => {
    const seq = [start, ...c.waypoints, start];
    return seq.map(idxOf);
  });

  const distances = await osrmTable(points);
  if (!distances) return candidates;

  const ranked = candidates
    .map((cand, i) => {
      let m = 0;
      for (let l = 0; l < legIdx[i].length - 1; l++) {
        const d = distances[legIdx[i][l]]?.[legIdx[i][l + 1]];
        if (d == null) return null;
        m += d;
      }
      return { cand, err: Math.abs(m / 1000 - targetKm) };
    })
    .filter((x): x is { cand: CandidateSpec; err: number } => x !== null)
    .sort((a, b) => a.err - b.err);

  if (ranked.length < 4) return candidates; // too few survivors — distrust the matrix
  return ranked.slice(0, keep).map((r) => r.cand);
}

/**
 * Loop generation algorithm (streamed).
 *
 * 1. Turn (duration, style) into a target distance and a ring radius.
 * 2. Fetch nice POIs around the start once (Overpass / OpenStreetMap).
 * 3. Build 12 candidate loops, each visiting POIs spread around the compass
 *    (rotated/varied per candidate); empty sectors use geometric points.
 * 4. Pre-rank with one OSRM `table` call, keep the 8 best-fitting candidates.
 * 5. Route each survivor on real roads via OSRM `route` (emitting a live
 *    `candidate` event per loop so the UI can ghost-draw them).
 * 6. Score each for the style (twistiness + small-road preference + distance
 *    fit) and return the best, keeping POI names on the waypoints.
 */
export async function generateLoop(
  start: LatLng,
  startName: string,
  durationMin: number,
  style: RideStyle,
  emit: ProgressEmitter
): Promise<RouteResult | null> {
  const targetKm = AVG_SPEED[style] * (durationMin / 60);

  emit({
    type: "ring",
    center: start,
    radiusKm: Math.round(ringRadiusKm(targetKm, 3) * 10) / 10,
    targetKm: Math.round(targetKm),
  });
  emit({ type: "status", message: "Scan OpenStreetMap (Overpass) — villages, points de vue, châteaux…" });

  // One Overpass call; pool reused across all candidates.
  const poolRadiusM = ringRadiusKm(targetKm, 3) * 1.25 * 1000;
  let pool: Poi[] = [];
  try {
    pool = await fetchPois(start, poolRadiusM, style);
  } catch {
    pool = [];
  }
  emit({
    type: "pois",
    count: pool.length,
    sample: pool.slice(0, 4).map((p) => p.name),
  });

  const NUM_CANDIDATES = 12;
  const ROUTE_BUDGET = 8; // route/v1 calls after table pre-ranking
  const candidates: CandidateSpec[] = Array.from(
    { length: NUM_CANDIDATES },
    (_, i) => {
      const points = i % 3 === 2 ? 4 : 3; // mix triangle & quad loops
      const ringKm = ringRadiusKm(targetKm, points);
      return {
        points,
        waypoints: buildWaypoints(start, pool, ringKm, points, Math.random() * 360),
      };
    }
  );

  emit({ type: "status", message: `${NUM_CANDIDATES} boucles candidates tracées — pré-tri OSRM (matrice de distances)…` });
  const shortlist = await tablePrefilter(start, candidates, targetKm, ROUTE_BUDGET);
  if (shortlist.length < candidates.length) {
    emit({
      type: "status",
      message: `Pré-tri : ${shortlist.length}/${NUM_CANDIDATES} candidats retenus (meilleur calibrage distance).`,
    });
  }

  let finished = 0;
  const built = await runPool(shortlist, 2, async (spec) => {
    const sequence = [
      start,
      ...spec.waypoints.map((w) => ({ lat: w.lat, lng: w.lng })),
      start,
    ];
    const route = await osrmRoute(sequence);
    finished++;
    if (!route) {
      emit({ type: "status", message: `Candidat ${finished}/${shortlist.length} : itinéraire impossible — écarté.` });
      return null;
    }

    const { score, breakdown } = scoreRoute(route, style, targetKm);
    const fastRoads = breakdown.highwayFraction + breakdown.mainRoadFraction;

    emit({
      type: "candidate",
      index: finished,
      total: shortlist.length,
      geometry: decimate(route.coordinates, 160),
      distanceKm: Math.round((route.distanceM / 1000) * 10) / 10,
      score,
      fastRoads: Math.round(fastRoads * 100) / 100,
    });

    // Use OSRM's road-snapped coords (drop first/last = start), keep POI names.
    const snapped =
      route.snapped.length >= spec.points + 2 ? route.snapped.slice(1, -1) : null;
    const waypoints: Waypoint[] = spec.waypoints.map((w, i) => {
      const c = snapped && snapped[i] ? snapped[i] : { lat: w.lat, lng: w.lng };
      return { lat: c.lat, lng: c.lng, name: w.name };
    });

    const result: RouteResult = {
      geometry: route.coordinates,
      waypoints,
      start,
      startName,
      distanceKm: Math.round((route.distanceM / 1000) * 10) / 10,
      durationMin: Math.round(route.durationS / 60),
      score,
      style,
      breakdown,
      targetKm: Math.round(targetKm),
    };

    const namedCount = waypoints.filter((w) => w.name).length;
    // Strongly prefer scenic secondary roads over A/N axes when picking the winner.
    const selectionScore = score + Math.min(namedCount, 4) * 5 - fastRoads * 55;
    return { result, selectionScore, fastRoads };
  });

  const valid = built.filter(
    (b): b is { result: RouteResult; selectionScore: number; fastRoads: number } =>
      b !== null
  );
  if (!valid.length) return null;

  // Drop candidates that are mostly nationales/autoroutes when alternatives exist.
  const scenic = valid.filter((b) => b.fastRoads <= 0.55);
  const pick = scenic.length > 0 ? scenic : valid;

  pick.sort((a, b) => b.selectionScore - a.selectionScore);
  emit({ type: "status", message: "Sélection du meilleur tracé — verrouillage de la boucle." });
  return pick[0].result;
}
