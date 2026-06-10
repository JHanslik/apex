import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { deviceId } from "./garage";
import type { SavedRide } from "./types";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/**
 * Supabase is strictly optional: without env vars the app is 100% local
 * (garage in localStorage) and every cloud helper below is a silent no-op.
 */
export const isSupabaseConfigured = Boolean(url && anonKey);

const client: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url!, anonKey!)
  : null;

/**
 * Cloud mirror of the garage, scoped by an anonymous per-browser device id
 * (no auth — démo-grade, see supabase/schema.sql). All helpers swallow errors:
 * cloud sync must never break the local-first flow.
 */
export async function cloudSave(saved: SavedRide): Promise<void> {
  if (!client) return;
  try {
    await client.from("apex_rides").insert({
      id: saved.id,
      device_id: deviceId(),
      name: saved.name,
      ride: saved.ride,
      created_at: saved.savedAt,
    });
  } catch {
    /* offline / RLS / quota — local copy already saved */
  }
}

export async function cloudList(): Promise<SavedRide[]> {
  if (!client) return [];
  try {
    const { data } = await client
      .from("apex_rides")
      .select("id,name,ride,created_at")
      .eq("device_id", deviceId())
      .order("created_at", { ascending: false })
      .limit(100);
    return (data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      savedAt: row.created_at,
      ride: row.ride,
    }));
  } catch {
    return [];
  }
}

export async function cloudRemove(id: string): Promise<void> {
  if (!client) return;
  try {
    await client.from("apex_rides").delete().eq("id", id).eq("device_id", deviceId());
  } catch {
    /* ignore */
  }
}
