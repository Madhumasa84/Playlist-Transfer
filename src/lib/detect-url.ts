import type { PlatformId } from "./types";

export interface DetectedPlaylistUrl {
  platform: PlatformId;
  id: string;
  canonicalUrl: string;
  storefront?: string;
}

function safeUrl(raw: string): URL | null {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url;
  } catch {
    return null;
  }
}

export function detectPlaylistUrl(raw: string): DetectedPlaylistUrl | null {
  const url = safeUrl(raw);
  if (!url) return null;
  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  const path = url.pathname;

  if (host === "open.spotify.com" || host === "spotify.com" || host === "play.spotify.com") {
    const match = path.match(/\/playlist\/([a-zA-Z0-9]+)/);
    if (match) {
      return {
        platform: "spotify",
        id: match[1],
        canonicalUrl: `https://open.spotify.com/playlist/${match[1]}`,
      };
    }
  }

  if (raw.trim().startsWith("spotify:playlist:")) {
    const id = raw.trim().slice("spotify:playlist:".length);
    if (/^[a-zA-Z0-9]+$/.test(id)) {
      return {
        platform: "spotify",
        id,
        canonicalUrl: `https://open.spotify.com/playlist/${id}`,
      };
    }
  }

  if (
    host === "youtube.com" ||
    host === "m.youtube.com" ||
    host === "music.youtube.com" ||
    host === "youtu.be"
  ) {
    const list = url.searchParams.get("list");
    if (list && /^[a-zA-Z0-9_-]+$/.test(list)) {
      return {
        platform: "youtube",
        id: list,
        canonicalUrl: `https://www.youtube.com/playlist?list=${list}`,
      };
    }
  }

  if (host === "music.apple.com" || host === "itunes.apple.com") {
    const match = path.match(/\/([a-z]{2})\/playlist\/(?:[^/]+\/)?(pl\.[a-zA-Z0-9-]+)/i);
    if (match) {
      return {
        platform: "apple",
        id: match[2],
        storefront: match[1].toLowerCase(),
        canonicalUrl: `https://music.apple.com/${match[1].toLowerCase()}/playlist/${match[2]}`,
      };
    }
    const loose = path.match(/(pl\.[a-zA-Z0-9-]+)/i);
    if (loose) {
      const storefront = path.split("/").filter(Boolean)[0] ?? "us";
      return {
        platform: "apple",
        id: loose[1],
        storefront: storefront.length === 2 ? storefront : "us",
        canonicalUrl: url.toString(),
      };
    }
  }

  if (host === "deezer.com" || host.endsWith(".deezer.com")) {
    const match = path.match(/\/playlist\/(\d+)/);
    if (match) {
      return {
        platform: "deezer",
        id: match[1],
        canonicalUrl: `https://www.deezer.com/playlist/${match[1]}`,
      };
    }
  }

  if (host === "soundcloud.com" || host === "m.soundcloud.com" || host === "on.soundcloud.com") {
    if (path.includes("/sets/")) {
      return {
        platform: "soundcloud",
        id: path,
        canonicalUrl: `https://soundcloud.com${path}`,
      };
    }
  }

  if (host === "tidal.com" || host === "listen.tidal.com") {
    const match = path.match(/\/playlist\/([a-zA-Z0-9-]+)/);
    if (match) {
      return {
        platform: "tidal",
        id: match[1],
        canonicalUrl: `https://tidal.com/playlist/${match[1]}`,
      };
    }
  }

  if (host === "music.amazon.com") {
    const match = path.match(/\/(?:user-)?playlists\/([a-zA-Z0-9]+)/);
    if (match) {
      return {
        platform: "amazon",
        id: match[1],
        canonicalUrl: `https://music.amazon.com/playlists/${match[1]}`,
      };
    }
  }

  return null;
}
