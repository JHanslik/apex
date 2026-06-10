# APEX — générateur de boucles moto

> Un départ, une durée, un style. APEX trace 12 boucles candidates sur de
> vraies routes, les score au virage près, et te rend la meilleure — en
> direct sur la carte, façon cockpit de nuit.

**100 % open data, zéro clé API requise** : OpenStreetMap (Overpass), OSRM
(serveur démo public), Photon + BAN pour le géocodage, tuiles CARTO dark.

## Lancer

```bash
npm install
npm run dev        # http://localhost:3000
```

C'est tout. Aucune variable d'environnement nécessaire.

## L'expérience

1. **Cockpit** — adresse avec autocomplete (Photon + BAN, navigation clavier),
   durée au slider (45 min → 6 h), style de ride **SPORT / SCENIC / CHILL**.
   L'accent de toute l'interface change avec le style.
2. **Génération streamée** — l'API répond en NDJSON : chaque boucle candidate
   se dessine en fantôme sur la carte pendant que la télémétrie loggue les
   scores en direct. Carte inclinée en cinématique pendant le calcul.
3. **Révélation** — les perdants s'éteignent, la boucle gagnante se trace en
   néon, un comet parcourt l'itinéraire en boucle, et le **compte-tours
   APEX SCORE** monte en aiguille.
4. **Exports** — GPX (trace + waypoints nommés), Google Maps (deep link avec
   étapes), Waze (un lien par étape — Waze ne supporte qu'une destination par
   lien).
5. **Garage** — sauvegarde locale (localStorage), rechargement instantané,
   synchro cloud Supabase *optionnelle*.

## L'algorithme

| Étape | Détail |
|---|---|
| 1. Cible | `distance = vitesse_moyenne[style] × durée` (SPORT 58, SCENIC 48, CHILL 45 km/h) |
| 2. Rayon | `r = cible / (1.35 × 3√3)` (triangles) ou `/ (1.35 × 4√2)` (quadrilatères) — 1.35 = facteur détour route réelle |
| 3. POIs | Overpass : villages, hameaux, points de vue, châteaux, forêts dans `r × 1.25` (cache 1 h en mémoire) |
| 4. Candidats | 12 boucles : POIs répartis par secteurs de boussole (rotation aléatoire), fallback géométrique si secteur vide |
| 5. Pré-tri | **1 appel `table/v1`** : matrice de distances routières → on ne route que les 8 candidats les mieux calibrés |
| 6. Routage | `route/v1/driving` (geometry GeoJSON + annotations). Pas de `exclude=` — le serveur démo répond 400 |
| 7. Score | twistiness (Σ|Δcap|/km, saturation 60°/km) + petites routes (`1 − fast×1.35`) + calibrage distance, pondérés par style. Malus dur si `fast > 0.45` |
| 8. Sélection | bonus POIs nommés (+5/POI, max 4), pénalité axes rapides (−55×fast), short-list `fast ≤ 0.55` |

Les vitesses par segment (annotations OSRM) servent de proxy de classe de
route : > 94 km/h ≈ autoroute, > 59 km/h ≈ nationale.

### Streaming NDJSON

`POST /api/generate` répond `application/x-ndjson`, un événement par ligne :

```
{"type":"ring",   ...}   zone de recherche
{"type":"pois",   ...}   POIs trouvés
{"type":"candidate", geometry, score, ...}   ← dessinés en direct
{"type":"winner", result}                    ← boucle finale complète
```

## Supabase (optionnel)

Sans configuration, le garage est 100 % local. Pour la synchro cloud :

1. Créer un projet Supabase, exécuter [`supabase/schema.sql`](supabase/schema.sql).
2. Copier `.env.example` → `.env.local` et remplir
   `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

Le gate est un simple check d'env (`isSupabaseConfigured`) : tous les helpers
cloud sont des no-op silencieux sinon. ⚠ Modèle démo sans auth (device id
anonyme) — voir l'avertissement dans le schéma.

## Limites connues

- **Serveur OSRM démo** : fair use, parfois lent ou indisponible. Une instance
  custom se branche via `OSRM_BASE_URL`.
- **Durée affichée** : estimation OSRM voiture ; la durée demandée pilote la
  *taille* de la boucle, pas la promesse de chrono.
- **Overpass** : timeout 22 s ; en cas d'échec, waypoints géométriques (la
  boucle reste générée, juste moins "touristique").

## Stack

Next.js 14 (App Router) · TypeScript · Tailwind · Leaflet (import dynamique,
SSR off) · WebAudio (sons synthétisés, coupés par défaut) ·
`prefers-reduced-motion` respecté.
