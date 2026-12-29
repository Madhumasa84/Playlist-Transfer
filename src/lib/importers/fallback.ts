import { ImportError, safeFetch } from "../http";
import { parseArtistTitle } from "../normalize";
import type { PlatformId, Playlist, Track } from "../types";

function tracksFromText(html: string): Track[] {
  const titles = [...html.matchAll(/"title"\s*:\s*"([^"]{2,120})"/g)].map((match) => match[1]);
  const artists = [...html.matchAll(/"artist(?:Name)?"\s*:\s*"([^"]{1,80})"/g)].map((match) => match[1]);
  const tracks: Track[] = [];
  for (let i = 0; i < Math.min(titles.length, 40); i += 1) {
    const parsed = parseArtistTitle(titles[i]);
    tracks.push({
      id: `fallback-${i}`,
      title: parsed.title,
      artist: parsed.artist || artists[i] || "",
    });
  }
  return tracks;
}

export async function importPublicPagePlaylist(
  platform: PlatformId,
  url: string,
  label: string,
): Promise<Playlist> {
  const page = await safeFetch(url);
  if (page.status === 404) {
    throw new ImportError(`That ${label} playlist was not found or is private.`, 404);
  }
  if (page.status === 401 || page.status === 403) {
    throw new ImportError(
      `${label} blocked a public read of that playlist. Export it as CSV or paste the track list instead.`,
      403,
    );
  }
  const titleMatch = page.body.match(/<title>(.*?)<\/title>/i);
  const tracks = tracksFromText(page.body);
  if (tracks.length === 0) {
    throw new ImportError(
      `${label} does not expose a public track list for that link. Paste a CSV, JSON, M3U, or Artist - Track list instead.`,
      422,
    );
  }
  return {
    title: titleMatch?.[1]?.replace(/\s+[|-].*$/, "") || `${label} playlist`,
    source: platform,
    sourceUrl: url,
    tracks,
    notice: `${label} import is best-effort. Review the track list before matching.`,
  };
}
