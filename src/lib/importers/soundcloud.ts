import { ImportError, safeFetch, safeJson } from "../http";
import { MAX_TRACKS } from "../limits";
import { parseArtistTitle } from "../normalize";
import type { Playlist, Track } from "../types";

interface SoundCloudTrack {
  id: number;
  title?: string;
  duration?: number;
  full_duration?: number;
  permalink_url?: string;
  artwork_url?: string;
  user?: { username?: string };
  publisher_metadata?: { artist?: string };
}

interface SoundCloudPlaylist {
  kind?: string;
  title?: string;
  artwork_url?: string;
  permalink_url?: string;
  user?: { username?: string };
  tracks?: SoundCloudTrack[];
  track_count?: number;
}

let cachedClientId: { value: string; expiresAt: number } | null = null;

export async function getSoundCloudClientId(): Promise<string> {
  if (cachedClientId && cachedClientId.expiresAt > Date.now()) return cachedClientId.value;
  const home = await safeFetch("https://soundcloud.com/");
  const scripts = [...home.body.matchAll(/src="(https:\/\/a-v2\.sndcdn\.com\/assets\/[^"]+\.js)"/g)].map(
    (match) => match[1],
  );
  for (const scriptUrl of scripts.reverse()) {
    const script = await safeFetch(scriptUrl);
    const match = script.body.match(/client_id\s*[:=]\s*"([a-zA-Z0-9]{20,})"/);
    if (match) {
      cachedClientId = { value: match[1], expiresAt: Date.now() + 6 * 60 * 60 * 1000 };
      return match[1];
    }
  }
  throw new ImportError("SoundCloud search is temporarily unavailable.", 502);
}

function toTrack(item: SoundCloudTrack, index: number): Track | null {
  if (!item.title) return null;
  const parsed = parseArtistTitle(item.title);
  const artist = item.publisher_metadata?.artist || parsed.artist || item.user?.username || "";
  return {
    id: String(item.id || index),
    title: parsed.artist ? parsed.title : item.title,
    artist,
    durationMs: item.full_duration || item.duration,
    sourceUrl: item.permalink_url,
    artworkUrl: item.artwork_url ?? undefined,
  };
}

export async function importSoundCloudPlaylist(canonicalUrl: string): Promise<Playlist> {
  const clientId = await getSoundCloudClientId();
  const resolved = await safeJson<SoundCloudPlaylist>(
    `https://api-v2.soundcloud.com/resolve?url=${encodeURIComponent(canonicalUrl)}&client_id=${clientId}`,
  );
  if (resolved.kind !== "playlist" || !resolved.tracks) {
    throw new ImportError("That SoundCloud link is not a public playlist.", 404);
  }

  const hydrated: SoundCloudTrack[] = [];
  const missing: number[] = [];
  for (const track of resolved.tracks.slice(0, MAX_TRACKS)) {
    if (track.title) hydrated.push(track);
    else missing.push(track.id);
  }

  for (let i = 0; i < missing.length; i += 50) {
    const ids = missing.slice(i, i + 50).join(",");
    const batch = await safeJson<SoundCloudTrack[]>(
      `https://api-v2.soundcloud.com/tracks?ids=${ids}&client_id=${clientId}`,
    );
    hydrated.push(...batch);
  }

  const tracks = hydrated
    .map((item, index) => toTrack(item, index))
    .filter((track): track is Track => Boolean(track))
    .slice(0, MAX_TRACKS);

  if (tracks.length === 0) {
    throw new ImportError("This SoundCloud playlist is empty or unavailable.", 404);
  }

  return {
    title: resolved.title || "SoundCloud playlist",
    artworkUrl: resolved.artwork_url,
    source: "soundcloud",
    sourceUrl: resolved.permalink_url || canonicalUrl,
    owner: resolved.user?.username,
    tracks,
    truncated: (resolved.track_count ?? tracks.length) > tracks.length,
    notice:
      (resolved.track_count ?? 0) > tracks.length
        ? `Imported the first ${tracks.length} tracks from this SoundCloud playlist.`
        : undefined,
  };
}
