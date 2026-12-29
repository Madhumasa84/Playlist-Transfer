import { detectPlaylistUrl } from "../detect-url";
import { ImportError } from "../http";
import { MAX_TRACKS } from "../limits";
import { SAMPLE_PLAYLIST } from "../sample";
import type { Playlist } from "../types";
import { importApplePlaylist } from "./apple";
import { importDeezerPlaylist } from "./deezer";
import { importPublicPagePlaylist } from "./fallback";
import { importSoundCloudPlaylist } from "./soundcloud";
import { importSpotifyPlaylist } from "./spotify";
import { importYoutubePlaylist } from "./youtube";

export async function importFromUrl(rawUrl: string): Promise<Playlist> {
  const detected = detectPlaylistUrl(rawUrl);
  if (!detected) {
    throw new ImportError(
      "Paste a public playlist link from Spotify, YouTube, Apple Music, Deezer, SoundCloud, Tidal, or Amazon Music.",
    );
  }

  let playlist: Playlist;
  switch (detected.platform) {
    case "spotify":
      playlist = await importSpotifyPlaylist(detected.id);
      break;
    case "youtube":
      playlist = await importYoutubePlaylist(detected.id);
      break;
    case "deezer":
      playlist = await importDeezerPlaylist(detected.id);
      break;
    case "apple":
      playlist = await importApplePlaylist(detected.id, detected.storefront);
      break;
    case "soundcloud":
      playlist = await importSoundCloudPlaylist(detected.canonicalUrl);
      break;
    case "tidal":
      playlist = await importPublicPagePlaylist("tidal", detected.canonicalUrl, "Tidal");
      break;
    case "amazon":
      playlist = await importPublicPagePlaylist("amazon", detected.canonicalUrl, "Amazon Music");
      break;
  }

  if (playlist.tracks.length > MAX_TRACKS) {
    playlist = {
      ...playlist,
      tracks: playlist.tracks.slice(0, MAX_TRACKS),
      truncated: true,
      notice: `Imported the first ${MAX_TRACKS} tracks.`,
    };
  }
  return playlist;
}

export function importSamplePlaylist(): Playlist {
  return SAMPLE_PLAYLIST;
}
