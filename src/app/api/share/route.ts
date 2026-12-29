import { NextResponse } from "next/server";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { saveShare } from "@/lib/share";
import { isSafeHttpUrl, youtubeQueueUrls } from "@/lib/links";
import { isPlatformId, type MatchConfidence, type SharePayload, type SourceKind } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!rateLimit(`share:${clientKey(request)}`, 15, 60_000)) {
    return NextResponse.json({ error: "Too many share links. Wait a moment and try again." }, { status: 429 });
  }
  try {
    const body = (await request.json()) as Partial<SharePayload> & { videoIds?: string[] };
    if (!body.playlistTitle || !body.destination || !isPlatformId(body.destination) || !Array.isArray(body.tracks)) {
      return NextResponse.json({ error: "Share payload is incomplete." }, { status: 400 });
    }
    const payload: SharePayload = {
      playlistTitle: String(body.playlistTitle).slice(0, 180),
      source: (body.source ?? "file") as SourceKind,
      destination: body.destination,
      createdAt: new Date().toISOString(),
      artworkUrl: body.artworkUrl && isSafeHttpUrl(body.artworkUrl) ? body.artworkUrl : undefined,
      tracks: body.tracks.slice(0, 150).map((track) => ({
        title: String(track.title ?? "").slice(0, 200),
        artist: String(track.artist ?? "").slice(0, 200),
        confidence: (track.confidence ?? "unmatched") as MatchConfidence,
        url: track.url && isSafeHttpUrl(track.url) ? track.url : undefined,
        selected: Boolean(track.selected),
      })),
      youtubeQueueUrls:
        body.destination === "youtube" ? youtubeQueueUrls(body.videoIds ?? []) : undefined,
    };
    const id = await saveShare(payload);
    return NextResponse.json({ id, path: `/t/${id}` });
  } catch {
    return NextResponse.json({ error: "Could not create a share page." }, { status: 500 });
  }
}
