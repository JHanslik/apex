import { NextResponse } from "next/server";
import {
  banFeaturesToPlaces,
  looksLikeAddress,
  mergePlaces,
  normalizeSearchQuery,
  photonFeaturesToPlaces,
} from "@/lib/geocode";

export const runtime = "nodejs";

const USER_AGENT = "ApexMoto/1.0 (school project)";
// Photon location bias defaults to the middle of France.
const DEFAULT_LAT = "46.6";
const DEFAULT_LON = "2.5";

async function fetchBan(q: string) {
  const url = new URL("https://api-adresse.data.gouv.fr/search/");
  url.searchParams.set("q", q);
  url.searchParams.set("limit", "8");
  url.searchParams.set("autocomplete", "1");

  const res = await fetch(url.toString(), {
    headers: { "User-Agent": USER_AGENT },
    cache: "no-store",
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) return [];
  const data = await res.json();
  return banFeaturesToPlaces(data.features ?? [], q);
}

async function fetchPhoton(q: string) {
  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", q);
  url.searchParams.set("limit", "8");
  url.searchParams.set("lang", "fr");
  url.searchParams.set("lat", DEFAULT_LAT);
  url.searchParams.set("lon", DEFAULT_LON);

  const res = await fetch(url.toString(), {
    headers: { "User-Agent": USER_AGENT },
    cache: "no-store",
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) return [];
  const data = await res.json();
  return photonFeaturesToPlaces(data.features ?? [], q);
}

/**
 * Address autocomplete: Photon (worldwide, per the spec) merged with the BAN
 * (Base Adresse Nationale) which is far better on precise French addresses.
 * BAN only fires when the query smells like a street address.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const raw = searchParams.get("q")?.trim() ?? "";
  const q = normalizeSearchQuery(raw);
  if (q.length < 2) {
    return NextResponse.json({ places: [] });
  }

  try {
    const wantBan = looksLikeAddress(q) || q.length >= 5;
    const [photonPlaces, banPlaces] = await Promise.all([
      fetchPhoton(q),
      wantBan ? fetchBan(q) : Promise.resolve([]),
    ]);

    return NextResponse.json({ places: mergePlaces([banPlaces, photonPlaces], q) });
  } catch {
    return NextResponse.json({ places: [] });
  }
}
