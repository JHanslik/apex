import { generateLoop } from "@/lib/loopGenerator";
import type { GenerateRequest, ProgressEvent, RideStyle } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const STYLES: RideStyle[] = ["SPORT", "SCENIC", "CHILL"];

/**
 * Streams the whole generation as NDJSON (one JSON event per line) so the UI
 * can ghost-draw candidate loops live while the algorithm works:
 *   status → ring → pois → candidate × N → winner   (or error)
 */
export async function POST(req: Request) {
  let body: GenerateRequest;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Corps JSON invalide." }, { status: 400 });
  }

  const { start, startName, durationMin, style } = body;
  if (
    !start ||
    typeof start.lat !== "number" ||
    typeof start.lng !== "number" ||
    Math.abs(start.lat) > 90 ||
    Math.abs(start.lng) > 180
  ) {
    return Response.json({ error: "Point de départ invalide." }, { status: 400 });
  }
  if (
    typeof durationMin !== "number" ||
    durationMin < 30 ||
    durationMin > 600
  ) {
    return Response.json(
      { error: "durationMin doit être entre 30 et 600 minutes." },
      { status: 400 }
    );
  }
  if (!STYLES.includes(style)) {
    return Response.json({ error: "Style de ride inconnu." }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (e: ProgressEvent) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {
          // client disconnected — generation keeps finishing silently
        }
      };

      try {
        const result = await generateLoop(
          { lat: start.lat, lng: start.lng },
          (startName || "").trim() || `${start.lat.toFixed(4)}, ${start.lng.toFixed(4)}`,
          Math.round(durationMin),
          style,
          emit
        );
        if (result) {
          emit({ type: "winner", result });
        } else {
          emit({
            type: "error",
            message:
              "Aucune boucle praticable trouvée ici. Essaie un autre départ ou une autre durée.",
          });
        }
      } catch {
        emit({
          type: "error",
          message: "Génération interrompue (services de routage indisponibles). Réessaie.",
        });
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
