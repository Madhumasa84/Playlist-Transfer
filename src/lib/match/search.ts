import { safeFetch, safeJson } from "../http";
import { destinationSearchUrl, youtubeWatchUrl } from "../links";
import { parseArtistTitle } from "../normalize";
import { getSoundCloudClientId } from "../importers/soundcloud";
import type { MatchCandidate, PlatformId, Track } from "../types";

interface ItunesResult {
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  trackTimeMillis?: number;
  trackViewUrl?: string;
  artworkUrl100?: string;
  trackId?: number;
}

interface DeezerResult {
  data?: Array<{
    id: number;
    title: string;
    duration: number;
    link: string;
    isrc?: string;
    artist?: { name?: string };
    album?: { title?: string; cover_medium?: string };
  }>;
}

interface YoutubeSearch {
  contents?: unknown;
}

const searchCache = new Map<string, MatchCandidate[]>();

function cacheKey(platform: string, query: string): string {
  return `${platform}:${query.toLowerCase()}`;
}

function remember(platform: string, query: string, results: MatchCandidate[]): MatchCandidate[] {
  searchCache.set(cacheKey(platform, query), results);
  if (searchCache.size > 400) {
    const first = searchCache.keys().next().value;
    if (first) searchCache.delete(first);
  }
  return results;
}

export async function searchItunes(query: string): Promise<MatchCandidate[]> {
  const cached = searchCache.get(cacheKey("apple", query));
  if (cached) return cached;
  const data = await safeJson<{ results?: ItunesResult[] }>(
    `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=8`,
  );
  const results = (data.results ?? []).flatMap((item) => {
    if (!item.trackName || !item.trackViewUrl) return [];
    return [
      {
        title: item.trackName,
        artist: item.artistName ?? "",
        album: item.collectionName,
        durationMs: item.trackTimeMillis,
        url: item.trackViewUrl.replace(/&uo=\d+/, ""),
        platform: "apple" as const,
        externalId: item.trackId ? String(item.trackId) : undefined,
        artworkUrl: item.artworkUrl100,
        score: 0,
        confirmedOnDestination: true,
      },
    ];
  });
  return remember("apple", query, results);
}

export async function searchDeezer(query: string): Promise<MatchCandidate[]> {
  const cached = searchCache.get(cacheKey("deezer", query));
  if (cached) return cached;
  const data = await safeJson<DeezerResult>(
    `https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=8`,
  );
  const results = (data.data ?? []).map((item) => ({
    title: item.title,
    artist: item.artist?.name ?? "",
    album: item.album?.title,
    durationMs: item.duration * 1000,
    url: item.link,
    platform: "deezer" as const,
    externalId: String(item.id),
    artworkUrl: item.album?.cover_medium,
    score: 0,
    confirmedOnDestination: true,
  }));
  return remember("deezer", query, results);
}

export async function lookupDeezerIsrc(isrc: string): Promise<MatchCandidate | null> {
  try {
    const item = await safeJson<{
      id?: number;
      title?: string;
      duration?: number;
      link?: string;
      artist?: { name?: string };
      album?: { title?: string; cover_medium?: string };
      error?: unknown;
    }>(`https://api.deezer.com/track/isrc:${encodeURIComponent(isrc)}`);
    if (!item.id || !item.title || item.error) return null;
    return {
      title: item.title,
      artist: item.artist?.name ?? "",
      album: item.album?.title,
      durationMs: (item.duration ?? 0) * 1000,
      url: item.link ?? `https://www.deezer.com/track/${item.id}`,
      platform: "deezer",
      externalId: String(item.id),
      artworkUrl: item.album?.cover_medium,
      score: 1,
      confirmedOnDestination: true,
    };
  } catch {
    return null;
  }
}

function collectYoutubeVideos(value: unknown, into: MatchCandidate[]) {
  if (!value || typeof value !== "object" || into.length >= 8) return;
  if (Array.isArray(value)) {
    for (const item of value) collectYoutubeVideos(item, into);
    return;
  }
  const node = value as Record<string, unknown>;
  const renderer = node.videoRenderer as
    | {
        videoId?: string;
        title?: { runs?: Array<{ text: string }> };
        ownerText?: { runs?: Array<{ text: string }> };
        lengthText?: { simpleText?: string };
      }
    | undefined;
  if (renderer?.videoId) {
    const rawTitle = renderer.title?.runs?.map((run) => run.text).join("") ?? "";
    const parsed = parseArtistTitle(rawTitle);
    const title = parsed.artist ? parsed.title : rawTitle;
    const artist = parsed.artist || renderer.ownerText?.runs?.[0]?.text || "";
    const length = renderer.lengthText?.simpleText;
    const parts = length?.split(":").map(Number) ?? [];
    const durationMs =
      parts.length === 2
        ? (parts[0] * 60 + parts[1]) * 1000
        : parts.length === 3
          ? (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000
          : undefined;
    if (title) {
      into.push({
        title,
        artist,
        durationMs,
        url: youtubeWatchUrl(renderer.videoId),
        platform: "youtube",
        externalId: renderer.videoId,
        artworkUrl: `https://i.ytimg.com/vi/${renderer.videoId}/hqdefault.jpg`,
        score: 0,
        confirmedOnDestination: true,
      });
    }
  }
  for (const child of Object.values(node)) collectYoutubeVideos(child, into);
}

export async function searchYoutube(query: string): Promise<MatchCandidate[]> {
  const cached = searchCache.get(cacheKey("youtube", query));
  if (cached) return cached;
  const apiKey = process.env.YOUTUBE_API_KEY?.trim();
  if (apiKey) {
    const data = await safeJson<{
      items?: Array<{
        id?: { videoId?: string };
        snippet?: { title?: string; channelTitle?: string; thumbnails?: { medium?: { url?: string } } };
      }>;
    }>(
      `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=8&q=${encodeURIComponent(query)}&key=${encodeURIComponent(apiKey)}`,
    );
    const results = (data.items ?? []).flatMap((item) => {
      const videoId = item.id?.videoId;
      if (!videoId || !item.snippet?.title) return [];
      const parsed = parseArtistTitle(item.snippet.title);
      return [
        {
          title: parsed.artist ? parsed.title : item.snippet.title,
          artist: parsed.artist || item.snippet.channelTitle || "",
          url: youtubeWatchUrl(videoId),
          platform: "youtube" as const,
          externalId: videoId,
          artworkUrl: item.snippet.thumbnails?.medium?.url,
          score: 0,
          confirmedOnDestination: true,
        },
      ];
    });
    return remember("youtube", query, results);
  }

  const data = await safeJson<YoutubeSearch>("https://www.youtube.com/youtubei/v1/search?prettyPrint=false", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      context: { client: { clientName: "WEB", clientVersion: "2.20241201.00.00" } },
      query,
    }),
  });
  const results: MatchCandidate[] = [];
  collectYoutubeVideos(data, results);
  return remember("youtube", query, results);
}

async function spotifyAppToken(): Promise<string | null> {
  const id = process.env.SPOTIFY_CLIENT_ID?.trim();
  const secret = process.env.SPOTIFY_CLIENT_SECRET?.trim();
  if (!id || !secret) return null;
  const response = await safeFetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ grant_type: "client_credentials" }),
  });
  if (response.status >= 400) return null;
  try {
    return (JSON.parse(response.body) as { access_token?: string }).access_token ?? null;
  } catch {
    return null;
  }
}

export async function searchSpotify(query: string): Promise<MatchCandidate[]> {
  const cached = searchCache.get(cacheKey("spotify", query));
  if (cached) return cached;
  const token = await spotifyAppToken();
  if (!token) return [];
  const data = await safeJson<{
    tracks?: {
      items?: Array<{
        id: string;
        name: string;
        duration_ms: number;
        external_urls?: { spotify?: string };
        artists?: Array<{ name: string }>;
        album?: { name?: string; images?: Array<{ url: string }> };
      }>;
    };
  }>(`https://api.spotify.com/v1/search?type=track&limit=8&q=${encodeURIComponent(query)}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  const results = (data.tracks?.items ?? []).map((item) => ({
    title: item.name,
    artist: (item.artists ?? []).map((artist) => artist.name).join(", "),
    album: item.album?.name,
    durationMs: item.duration_ms,
    url: item.external_urls?.spotify ?? `https://open.spotify.com/track/${item.id}`,
    platform: "spotify" as const,
    externalId: item.id,
    artworkUrl: item.album?.images?.[0]?.url,
    score: 0,
    confirmedOnDestination: true,
  }));
  return remember("spotify", query, results);
}

export async function searchSoundCloud(query: string): Promise<MatchCandidate[]> {
  const cached = searchCache.get(cacheKey("soundcloud", query));
  if (cached) return cached;
  const clientId = await getSoundCloudClientId();
  const data = await safeJson<{
    collection?: Array<{
      id: number;
      title?: string;
      duration?: number;
      permalink_url?: string;
      artwork_url?: string;
      user?: { username?: string };
    }>;
  }>(
    `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(query)}&client_id=${clientId}&limit=8`,
  );
  const results = (data.collection ?? []).flatMap((item) => {
    if (!item.title || !item.permalink_url) return [];
    return [
      {
        title: item.title,
        artist: item.user?.username ?? "",
        durationMs: item.duration,
        url: item.permalink_url,
        platform: "soundcloud" as const,
        externalId: String(item.id),
        artworkUrl: item.artwork_url,
        score: 0,
        confirmedOnDestination: true,
      },
    ];
  });
  return remember("soundcloud", query, results);
}

export async function searchDestination(platform: PlatformId, query: string): Promise<MatchCandidate[]> {
  switch (platform) {
    case "apple":
      return searchItunes(query);
    case "deezer":
      return searchDeezer(query);
    case "youtube":
      return searchYoutube(query);
    case "spotify":
      return searchSpotify(query);
    case "soundcloud":
      return searchSoundCloud(query);
    case "tidal":
    case "amazon":
      return [];
  }
}

export async function canonicalCandidates(track: Track): Promise<MatchCandidate[]> {
  const query = [track.artist, track.title].filter(Boolean).join(" ");
  const [deezer, itunes] = await Promise.all([
    searchDeezer(query).catch(() => []),
    searchItunes(query).catch(() => []),
  ]);
  return [...deezer, ...itunes];
}

export function searchLinkCandidate(platform: PlatformId, track: Track, score: number): MatchCandidate {
  return {
    title: track.title,
    artist: track.artist,
    album: track.album,
    durationMs: track.durationMs,
    url: destinationSearchUrl(platform, track),
    platform,
    score,
    confirmedOnDestination: false,
  };
}
