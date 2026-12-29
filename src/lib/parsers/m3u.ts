import { parseArtistTitle, parseDurationToMs, slugId } from "../normalize";
import type { Track } from "../types";

export function parseM3u(content: string): Track[] {
  const lines = content.replace(/^\uFEFF/, "").split(/\r?\n/);
  const tracks: Track[] = [];
  let pending: { durationMs?: number; title: string; artist: string } | null = null;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line === "#EXTM3U") continue;
    if (line.startsWith("#EXTINF:")) {
      const payload = line.slice("#EXTINF:".length);
      const comma = payload.indexOf(",");
      const durationPart = comma >= 0 ? payload.slice(0, comma) : payload;
      const label = comma >= 0 ? payload.slice(comma + 1).trim() : "";
      const parsed = parseArtistTitle(label);
      pending = {
        durationMs: parseDurationToMs(durationPart.split(" ")[0]),
        title: parsed.title || label,
        artist: parsed.artist,
      };
      continue;
    }
    if (line.startsWith("#")) continue;
    const fallback = parseArtistTitle(decodeURIComponent(line.split("/").pop() ?? line));
    const title = pending?.title || fallback.title;
    const artist = pending?.artist || fallback.artist;
    if (!title) {
      pending = null;
      continue;
    }
    tracks.push({
      id: slugId("m3u", tracks.length, title, artist),
      title,
      artist,
      durationMs: pending?.durationMs,
      sourceUrl: /^https?:\/\//i.test(line) ? line : undefined,
    });
    pending = null;
  }

  if (pending?.title) {
    tracks.push({
      id: slugId("m3u", tracks.length, pending.title, pending.artist),
      title: pending.title,
      artist: pending.artist,
      durationMs: pending.durationMs,
    });
  }

  return tracks;
}
