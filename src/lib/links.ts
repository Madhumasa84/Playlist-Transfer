import type { PlatformId, Track } from "./types";

export function destinationSearchUrl(platform: PlatformId, track: Pick<Track, "title" | "artist">): string {
  const query = [track.artist, track.title].filter(Boolean).join(" ");
  const encoded = encodeURIComponent(query);
  switch (platform) {
    case "spotify":
      return `https://open.spotify.com/search/${encoded}`;
    case "youtube":
      return `https://www.youtube.com/results?search_query=${encoded}`;
    case "apple":
      return `https://music.apple.com/search?term=${encoded}`;
    case "deezer":
      return `https://www.deezer.com/search/${encoded}`;
    case "soundcloud":
      return `https://soundcloud.com/search?q=${encoded}`;
    case "tidal":
      return `https://tidal.com/search?q=${encoded}`;
    case "amazon":
      return `https://music.amazon.com/search/${encoded}`;
  }
}

export function youtubeWatchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

export function youtubeQueueUrls(videoIds: string[], chunkSize = 50): string[] {
  const ids = videoIds.filter((id) => /^[a-zA-Z0-9_-]{6,}$/.test(id));
  const urls: string[] = [];
  for (let i = 0; i < ids.length; i += chunkSize) {
    urls.push(`https://www.youtube.com/watch_videos?video_ids=${ids.slice(i, i + chunkSize).join(",")}`);
  }
  return urls;
}

export function isSafeHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}
