import type { RouteResult, SavedRide } from "./types";

const KEY = "apex.garage.v1";

function read(): SavedRide[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function write(rides: SavedRide[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(rides));
  } catch {
    // quota exceeded or storage disabled — the save button will appear to no-op,
    // acceptable for a local-first feature
  }
}

export function listRides(): SavedRide[] {
  return read();
}

export function saveRide(ride: RouteResult, name: string): SavedRide {
  const saved: SavedRide = {
    id:
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    name: name.trim() || "Boucle sans nom",
    savedAt: new Date().toISOString(),
    ride,
  };
  write([saved, ...read()]);
  return saved;
}

export function removeRide(id: string) {
  write(read().filter((r) => r.id !== id));
}

/** Stable anonymous id for this browser — scopes cloud rows without auth. */
export function deviceId(): string {
  if (typeof window === "undefined") return "server";
  const K = "apex.device.v1";
  let id = window.localStorage.getItem(K);
  if (!id) {
    id =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    window.localStorage.setItem(K, id);
  }
  return id;
}
