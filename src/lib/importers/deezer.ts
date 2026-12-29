import { ImportError, safeJson } from "../http";
import { MAX_TRACKS } from "../limits";
import type { Playlist, Track } from "../types";

interface DeezerPlaylist {
  id: number;
  title: string;
  description?: string;
  picture_xl?: string;
  picture_big?: string;
  creator?: { name?: string };
  nb_tracks?: number;
  error?: { message?: string };
}

interface DeezerTrackPage {
  data: Array<{
    id: number;
    title: string;
    duration: number;
    isrc?: string;
    link?: string;
    artist?: { name?: string };
    album?: { title?: string; cover_medium?: string };
  }>;
  next?: string;
  total?: number;
  error?: { message?: string };
}

export async function importDeezerPlaylist(playlistId: string): Promise<Playlist> {
  const playlist = await safeJson<DeezerPlaylist>(`https://api.deezer.com/playlist/${playlistId}`);
  if (playlist.error || !playlist.title) {
    throw new ImportError("That Deezer playlist was not found or is private.", 404);
  }

  const tracks: Track[] = [];
  let next: string | undefined = `https://api.deezer.com/playlist/${playlistId}/tracks?limit=100&index=0`;
  while (next && tracks.length < MAX_TRACKS) {
    const page: DeezerTrackPage = await safeJson<DeezerTrackPage>(next);
    if (page.error) break;
    for (const item of page.data ?? []) {
      tracks.push({
        id: String(item.id),
        title: item.title,
        artist: item.artist?.name ?? "",
        album: item.album?.title,
        durationMs: item.duration * 1000,
        isrc: item.isrc,
        sourceUrl: item.link,
        artworkUrl: item.album?.cover_medium,
      });
      if (tracks.length >= MAX_TRACKS) break;
    }
    next = page.next;
  }

  if (tracks.length === 0) {
    throw new ImportError("This Deezer playlist is empty or unavailable.", 404);
  }

  return {
    title: playlist.title,
    description: playlist.description,
    artworkUrl: playlist.picture_xl || playlist.picture_big,
    source: "deezer",
    sourceUrl: `https://www.deezer.com/playlist/${playlistId}`,
    owner: playlist.creator?.name,
    tracks,
    truncated: (playlist.nb_tracks ?? tracks.length) > tracks.length,
    notice:
      (playlist.nb_tracks ?? 0) > tracks.length
        ? `Imported the first ${tracks.length} tracks from this Deezer playlist.`
        : undefined,
  };
}
