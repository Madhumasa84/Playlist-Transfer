import { formatDuration } from "./normalize";
import type { PlatformId, TrackMatch } from "./types";

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function selectedMatches(matches: TrackMatch[]): TrackMatch[] {
  return matches.filter((match) => match.selected);
}

export function exportCsv(matches: TrackMatch[], destination: PlatformId): string {
  const rows = [
    ["title", "artist", "album", "duration", "confidence", "destination", "url"].join(","),
  ];
  for (const match of selectedMatches(matches)) {
    const track = match.best ?? match.source;
    rows.push(
      [
        csvEscape(track.title),
        csvEscape(track.artist),
        csvEscape(match.best?.album ?? match.source.album ?? ""),
        csvEscape(formatDuration(match.best?.durationMs ?? match.source.durationMs)),
        match.confidence,
        destination,
        csvEscape(match.best?.url ?? ""),
      ].join(","),
    );
  }
  return `${rows.join("\n")}\n`;
}

export function exportJson(
  playlistTitle: string,
  matches: TrackMatch[],
  destination: PlatformId,
): string {
  return `${JSON.stringify(
    {
      title: playlistTitle,
      destination,
      exportedAt: new Date().toISOString(),
      tracks: selectedMatches(matches).map((match) => ({
        title: match.best?.title ?? match.source.title,
        artist: match.best?.artist ?? match.source.artist,
        album: match.best?.album ?? match.source.album,
        durationMs: match.best?.durationMs ?? match.source.durationMs,
        confidence: match.confidence,
        url: match.best?.url,
        sourceTitle: match.source.title,
        sourceArtist: match.source.artist,
      })),
    },
    null,
    2,
  )}\n`;
}

export function exportM3u(playlistTitle: string, matches: TrackMatch[]): string {
  const lines = ["#EXTM3U", `#PLAYLIST:${playlistTitle}`];
  for (const match of selectedMatches(matches)) {
    const title = match.best?.title ?? match.source.title;
    const artist = match.best?.artist ?? match.source.artist;
    const durationMs = match.best?.durationMs ?? match.source.durationMs ?? 0;
    const seconds = durationMs ? Math.round(durationMs / 1000) : -1;
    lines.push(`#EXTINF:${seconds},${artist} - ${title}`);
    lines.push(match.best?.url ?? `${artist} - ${title}`);
  }
  return `${lines.join("\n")}\n`;
}
