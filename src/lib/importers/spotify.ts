import { ImportError, extractJsonAssignment, safeFetch, safeJson } from "../http";
import { MAX_TRACKS } from "../limits";
import { slugId } from "../normalize";
import type { Playlist, Track } from "../types";

interface EmbedTrack {
  uri?: string;
  title?: string;
  subtitle?: string;
  duration?: number;
}

interface EmbedEntity {
  name?: string;
  title?: string;
  subtitle?: string;
  coverArt?: { sources?: Array<{ url?: string }> };
  trackList?: EmbedTrack[];
}

interface SpotifyToken {
  access_token: string;
}

interface SpotifyPlaylist {
  name: string;
  description?: string;
  images?: Array<{ url: string }>;
  owner?: { display_name?: string };
  tracks: {
    total: number;
    next: string | null;
    items: Array<{
      track: {
        id: string;
        name: string;
        duration_ms: number;
        external_ids?: { isrc?: string };
        external_urls?: { spotify?: string };
        artists?: Array<{ name: string }>;
        album?: { name?: string; images?: Array<{ url: string }> };
      } | null;
    }>;
  };
}

async function spotifyAppToken(): Promise<string | null> {
  const id = process.env.SPOTIFY_CLIENT_ID?.trim();
  const secret = process.env.SPOTIFY_CLIENT_SECRET?.trim();
  if (!id || !secret) return null;
  const body = new URLSearchParams({ grant_type: "client_credentials" });
  const response = await safeFetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body,
  });
  if (response.status >= 400) return null;
  try {
    return (JSON.parse(response.body) as SpotifyToken).access_token ?? null;
  } catch {
    return null;
  }
}

async function importViaApi(playlistId: string, token: string): Promise<Playlist> {
  const playlist = await safeJson<SpotifyPlaylist>(
    `https://api.spotify.com/v1/playlists/${playlistId}`,
    { headers: { authorization: `Bearer ${token}` } },
  );
  const tracks: Track[] = [];
  let next: string | null = `https://api.spotify.com/v1/playlists/${playlistId}/tracks?limit=100`;
  while (next && tracks.length < MAX_TRACKS) {
    const page: SpotifyPlaylist["tracks"] = await safeJson<SpotifyPlaylist["tracks"]>(next, {
      headers: { authorization: `Bearer ${token}` },
    });
    for (const item of page.items) {
      const track = item.track;
      if (!track?.name) continue;
      tracks.push({
        id: track.id || slugId("spotify", tracks.length, track.name, ""),
        title: track.name,
        artist: (track.artists ?? []).map((artist) => artist.name).join(", "),
        album: track.album?.name,
        durationMs: track.duration_ms,
        isrc: track.external_ids?.isrc,
        sourceUrl: track.external_urls?.spotify,
        artworkUrl: track.album?.images?.[0]?.url,
      });
      if (tracks.length >= MAX_TRACKS) break;
    }
    next = page.next;
  }
  return {
    title: playlist.name,
    description: playlist.description,
    artworkUrl: playlist.images?.[0]?.url,
    source: "spotify",
    sourceUrl: `https://open.spotify.com/playlist/${playlistId}`,
    owner: playlist.owner?.display_name,
    tracks,
    truncated: (playlist.tracks?.total ?? tracks.length) > tracks.length,
    notice:
      (playlist.tracks?.total ?? 0) > tracks.length
        ? `Imported the first ${tracks.length} tracks from this Spotify playlist.`
        : undefined,
  };
}

async function importViaEmbed(playlistId: string): Promise<Playlist> {
  const page = await safeFetch(`https://open.spotify.com/embed/playlist/${playlistId}`);
  if (page.status === 404) throw new ImportError("That Spotify playlist was not found or is private.", 404);
  if (page.status >= 400) throw new ImportError("Spotify could not open that playlist.", 502);

  const nextDataMatch = page.body.match(
    /<script id="__NEXT_DATA__" type="application\/json">(.*?)<\/script>/,
  );
  let entity: EmbedEntity | null = null;
  if (nextDataMatch) {
    try {
      const data = JSON.parse(nextDataMatch[1]) as {
        props?: { pageProps?: { state?: { data?: { entity?: EmbedEntity } } } };
      };
      entity = data.props?.pageProps?.state?.data?.entity ?? null;
    } catch {
      entity = null;
    }
  }
  if (!entity) {
    entity = extractJsonAssignment(page.body, "__NEXT_DATA__") as EmbedEntity | null;
  }
  const list = entity?.trackList ?? [];
  if (!entity || list.length === 0) {
    throw new ImportError(
      "This Spotify playlist looks private, empty, or unavailable without signing in.",
      403,
    );
  }

  const tracks = list.slice(0, MAX_TRACKS).flatMap((item, index) => {
    if (!item.title) return [];
    const id = item.uri?.split(":").pop() ?? slugId("spotify", index, item.title, item.subtitle ?? "");
    return [
      {
        id,
        title: item.title,
        artist: (item.subtitle ?? "").replace(/\u00a0/g, " "),
        durationMs: item.duration,
        sourceUrl: item.uri ? `https://open.spotify.com/track/${id}` : undefined,
      },
    ];
  });

  return {
    title: entity.title || entity.name || "Spotify playlist",
    artworkUrl: entity.coverArt?.sources?.[0]?.url,
    source: "spotify",
    sourceUrl: `https://open.spotify.com/playlist/${playlistId}`,
    owner: entity.subtitle,
    tracks,
    truncated: list.length >= 100 || list.length >= MAX_TRACKS,
    notice:
      list.length >= 100
        ? "Spotify’s public embed lists up to 100 tracks. Add optional Spotify API credentials to import longer playlists."
        : undefined,
  };
}

export async function importSpotifyPlaylist(playlistId: string): Promise<Playlist> {
  const token = await spotifyAppToken();
  if (token) {
    try {
      return await importViaApi(playlistId, token);
    } catch {
      // Fall back to the public embed if API credentials cannot read this playlist.
    }
  }
  return importViaEmbed(playlistId);
}
