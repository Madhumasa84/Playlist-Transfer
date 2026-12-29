import { NextResponse } from "next/server";
import { MAX_MATCH_BATCH } from "@/lib/limits";
import { matchTracks } from "@/lib/match/engine";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { isPlatformId, type Track } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!rateLimit(`match:${clientKey(request)}`, 40, 60_000)) {
    return NextResponse.json({ error: "Too many match requests. Wait a moment and try again." }, { status: 429 });
  }

  try {
    const body = (await request.json()) as { tracks?: Track[]; destination?: string };
    if (!body.destination || !isPlatformId(body.destination)) {
      return NextResponse.json({ error: "Choose a destination platform." }, { status: 400 });
    }
    const tracks = Array.isArray(body.tracks) ? body.tracks.slice(0, MAX_MATCH_BATCH) : [];
    if (tracks.length === 0) {
      return NextResponse.json({ error: "No tracks to match." }, { status: 400 });
    }
    const matches = await matchTracks(tracks, body.destination);
    return NextResponse.json({ matches });
  } catch {
    return NextResponse.json({ error: "Matching failed. Try again in a moment." }, { status: 502 });
  }
}
