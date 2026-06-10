import type { LatLng } from "./types";

const OSRM_BASE = process.env.OSRM_BASE_URL || "https://router.project-osrm.org";
const USER_AGENT = "ApexMoto/1.0 (school project)";

export interface OsrmRoute {
  /** Full geometry as [lng, lat] pairs (GeoJSON order). */
  coordinates: [number, number][];
  distanceM: number;
  durationS: number;
  /** Per-segment distance/duration, used to infer road speed (motorway detection). */
  segments: { distance: number; duration: number }[];
  /** Road-snapped input points (start, B, C, ..., start). */
  snapped: LatLng[];
}

/**
 * Ask OSRM to route through an ordered list of points and return the real,
 * road-following geometry. Returns null on any failure so the generator can
 * simply skip a bad candidate. NOTE: no `exclude=` param — the public demo
 * server answers 400 to it.
 */
export async function osrmRoute(points: LatLng[]): Promise<OsrmRoute | null> {
  const coordStr = points.map((p) => `${p.lng},${p.lat}`).join(";");
  const url =
    `${OSRM_BASE}/route/v1/driving/${coordStr}` +
    `?overview=full&geometries=geojson&annotations=distance,duration&steps=false`;

  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT },
      // routing is dynamic; never cache
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.code !== "Ok" || !Array.isArray(data.routes) || !data.routes.length) {
      return null;
    }

    const route = data.routes[0];
    const coordinates = route.geometry.coordinates as [number, number][];

    const segments: { distance: number; duration: number }[] = [];
    for (const leg of route.legs ?? []) {
      const ann = leg.annotation;
      if (ann?.distance && ann?.duration) {
        for (let i = 0; i < ann.distance.length; i++) {
          segments.push({ distance: ann.distance[i], duration: ann.duration[i] });
        }
      }
    }

    const snapped: LatLng[] = (data.waypoints ?? []).map((w: any) => ({
      lng: w.location[0],
      lat: w.location[1],
    }));

    return {
      coordinates,
      distanceM: route.distance,
      durationS: route.duration,
      segments,
      snapped,
    };
  } catch {
    return null;
  }
}

/**
 * OSRM table service: road distances (meters) between every pair of points.
 * Used to pre-rank candidate loops cheaply before paying a full route/v1 call
 * each. `null` cells mean "no route". Returns null if the call itself fails —
 * the generator then simply skips the pre-ranking step.
 */
export async function osrmTable(
  points: LatLng[]
): Promise<(number | null)[][] | null> {
  const coordStr = points.map((p) => `${p.lng},${p.lat}`).join(";");
  const url = `${OSRM_BASE}/table/v1/driving/${coordStr}?annotations=distance`;

  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.code !== "Ok" || !Array.isArray(data.distances)) return null;
    return data.distances as (number | null)[][];
  } catch {
    return null;
  }
}
