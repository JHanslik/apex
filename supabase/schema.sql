-- ----------------------------------------------------------------------------
-- APEX — schéma Supabase OPTIONNEL (synchro cloud du garage).
-- L'app fonctionne intégralement sans : le garage reste en localStorage.
--
-- ⚠ Modèle démo : pas d'authentification. Les lignes sont scellées par un
-- device_id anonyme généré côté navigateur. La clé anon peut donc écrire dans
-- la table (RLS ouverte en insert) — acceptable pour un projet école, à ne PAS
-- reproduire tel quel en production (passer sur Supabase Auth + policies par
-- user_id).
-- ----------------------------------------------------------------------------

create table if not exists public.apex_rides (
  id uuid primary key,
  device_id text not null,
  name text not null check (char_length(name) between 1 and 120),
  ride jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists apex_rides_device_idx
  on public.apex_rides (device_id, created_at desc);

alter table public.apex_rides enable row level security;

-- Lecture / écriture / suppression via la clé anon (démo).
drop policy if exists "apex_rides_select" on public.apex_rides;
create policy "apex_rides_select"
  on public.apex_rides for select
  to anon
  using (true);

drop policy if exists "apex_rides_insert" on public.apex_rides;
create policy "apex_rides_insert"
  on public.apex_rides for insert
  to anon
  with check (
    char_length(device_id) <= 64
    and pg_column_size(ride) < 600000 -- ~600 Ko max par tracé
  );

drop policy if exists "apex_rides_delete" on public.apex_rides;
create policy "apex_rides_delete"
  on public.apex_rides for delete
  to anon
  using (true);
