import { NextResponse } from "next/server";
import { safeFetch, safeJson } from "@/lib/http";
import { openSession, readCookie } from "@/lib/oauth";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import type { TrackMatch } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!rateLimit(`create:${clientKey(request)}`, 8, 60_000)) {
    return NextResponse.json({ error: "Too many playlist creates. Wait a moment." }, { status: 429 });
  }
  const session = await openSession<{ provider: string; accessToken?: string }>(readCookie(request));
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Connect Spotify or YouTube first." }, { status: 401 });
  }

  const body = (await request.json()) as { title?: string; matches?: TrackMatch[] };
  const title = body.title?.trim() || "Transferred playlist";
  const matches = (body.matches ?? []).filter((match) => match.selected && match.best);

  try {
    if (session.provider === "spotify") {
      const me = await safeJson<{ id: string }>("https://api.spotify.com/v1/me", {
        headers: { authorization: `Bearer ${session.accessToken}` },
      });
      const created = await safeFetch(`https://api.spotify.com/v1/users/${me.id}/playlists`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${session.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ name: title, description: "Transferred with Playlist Bridge", public: false }),
      });
      const playlist = JSON.parse(created.body) as { id?: string; external_urls?: { spotify?: string } };
      if (!playlist.id) throw new Error("create failed");
      const uris = matches
        .map((match) => match.best?.externalId)
        .filter((id): id is string => Boolean(id))
        .map((id) => `spotify:track:${id}`);
      for (let i = 0; i < uris.length; i += 100) {
        await safeFetch(`https://api.spotify.com/v1/playlists/${playlist.id}/tracks`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${session.accessToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ uris: uris.slice(i, i + 100) }),
        });
      }
      return NextResponse.json({ url: playlist.external_urls?.spotify, added: uris.length });
    }

    if (session.provider === "youtube") {
      const created = await safeFetch(
        "https://www.googleapis.com/youtube/v3/playlists?part=snippet,status",
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${session.accessToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            snippet: { title, description: "Transferred with Playlist Bridge" },
            status: { privacyStatus: "private" },
          }),
        },
      );
      const playlist = JSON.parse(created.body) as { id?: string };
      if (!playlist.id) throw new Error("create failed");
      let added = 0;
      for (const match of matches) {
        const videoId = match.best?.externalId;
        if (!videoId) continue;
        const inserted = await safeFetch(
          "https://www.googleapis.com/youtube/v3/playlistItems?part=snippet",
          {
            method: "POST",
            headers: {
              authorization: `Bearer ${session.accessToken}`,
              "content-type": "application/json",
            },
            body: JSON.stringify({
              snippet: {
                playlistId: playlist.id,
                resourceId: { kind: "youtube#video", videoId },
              },
            }),
          },
        );
        if (inserted.status < 400) added += 1;
      }
      return NextResponse.json({
        url: `https://www.youtube.com/playlist?list=${playlist.id}`,
        added,
      });
    }

    return NextResponse.json({ error: "Unsupported destination for direct create." }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "Could not create the destination playlist." }, { status: 502 });
  }
}
