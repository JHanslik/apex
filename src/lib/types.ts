export type RideStyle = "SPORT" | "SCENIC" | "CHILL";

/** Average moving speed (km/h) used to translate a duration into a target distance. */
export const AVG_SPEED: Record<RideStyle, number> = {
  SPORT: 58,
  SCENIC: 48,
  CHILL: 45,
};

export interface LatLng {
  lat: number;
  lng: number;
}

/** A loop waypoint — carries a POI name when it was placed on a point of interest. */
export interface Waypoint extends LatLng {
  name?: string;
}

export interface GenerateRequest {
  start: LatLng;
  startName: string;
  durationMin: number;
  style: RideStyle;
}

export interface ScoreBreakdown {
  turnsPerKm: number;
  twistiness: number; // 0..1
  highwayFraction: number; // 0..1 — motorway-like (fast) segments
  mainRoadFraction: number; // 0..1 — nationale / fast main-road segments
}

/** A fully generated loop, as streamed back by POST /api/generate. */
export interface RouteResult {
  geometry: [number, number][]; // [lng, lat] pairs (GeoJSON order)
  waypoints: Waypoint[]; // road-snapped intermediate points (B, C, ...), named when on a POI
  start: LatLng;
  startName: string;
  distanceKm: number;
  durationMin: number;
  score: number; // 0..100 "apex score"
  style: RideStyle;
  breakdown: ScoreBreakdown;
  /** Distance the rider asked for (km) — lets the UI show the distance-fit bar. */
  targetKm?: number;
}

/** NDJSON events streamed by /api/generate while the algorithm runs. */
export type ProgressEvent =
  | { type: "status"; message: string }
  | { type: "ring"; center: LatLng; radiusKm: number; targetKm: number }
  | { type: "pois"; count: number; sample: string[] }
  | {
      type: "candidate";
      index: number;
      total: number;
      geometry: [number, number][]; // simplified [lng, lat] for live ghost display
      distanceKm: number;
      score: number;
      fastRoads: number; // 0..1
    }
  | { type: "winner"; result: RouteResult }
  | { type: "error"; message: string };

/** A ride stored in the garage (localStorage, mirrored to Supabase when configured). */
export interface SavedRide {
  id: string;
  name: string;
  savedAt: string; // ISO date
  ride: RouteResult;
}
