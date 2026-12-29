import type { PlatformId } from "./types";

export interface PlatformInfo {
  id: PlatformId;
  name: string;
  shortName: string;
  importHint: string;
  accent: string;
}

export const PLATFORMS: PlatformInfo[] = [
  {
    id: "spotify",
    name: "Spotify",
    shortName: "Spotify",
    importHint: "open.spotify.com/playlist/…",
    accent: "#1DB954",
  },
  {
    id: "youtube",
    name: "YouTube / YouTube Music",
    shortName: "YouTube",
    importHint: "youtube.com/playlist?list=…",
    accent: "#FF4E45",
  },
  {
    id: "apple",
    name: "Apple Music",
    shortName: "Apple Music",
    importHint: "music.apple.com/…/playlist/…",
    accent: "#FA586A",
  },
  {
    id: "deezer",
    name: "Deezer",
    shortName: "Deezer",
    importHint: "deezer.com/playlist/…",
    accent: "#A238FF",
  },
  {
    id: "soundcloud",
    name: "SoundCloud",
    shortName: "SoundCloud",
    importHint: "soundcloud.com/…/sets/…",
    accent: "#FF5500",
  },
  {
    id: "tidal",
    name: "Tidal",
    shortName: "Tidal",
    importHint: "tidal.com/playlist/…",
    accent: "#00FFFF",
  },
  {
    id: "amazon",
    name: "Amazon Music",
    shortName: "Amazon Music",
    importHint: "music.amazon.com/playlists/…",
    accent: "#25D1DA",
  },
];

export function platformName(id: PlatformId): string {
  return PLATFORMS.find((platform) => platform.id === id)?.name ?? id;
}

export function platformShortName(id: PlatformId): string {
  return PLATFORMS.find((platform) => platform.id === id)?.shortName ?? id;
}
