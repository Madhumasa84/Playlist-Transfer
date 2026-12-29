import { parseDurationToMs, slugId } from "../normalize";
import type { Track } from "../types";

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if ((char === "," || char === "\t" || char === ";") && !quoted) {
      cells.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
}

function headerIndex(headers: string[], names: string[]): number {
  return headers.findIndex((header) => names.includes(header));
}

export function parseCsv(content: string): Track[] {
  const lines = content
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const first = splitCsvLine(lines[0]).map((cell) => cell.toLowerCase());
  const looksLikeHeader = first.some((cell) =>
    ["title", "track", "name", "song", "artist", "album", "isrc", "duration"].includes(cell),
  );

  const headers = looksLikeHeader ? first : [];
  const rows = looksLikeHeader ? lines.slice(1) : lines;
  const titleIdx = looksLikeHeader
    ? headerIndex(headers, ["title", "track", "name", "song", "track name", "track_name"])
    : 0;
  const artistIdx = looksLikeHeader
    ? headerIndex(headers, ["artist", "artists", "artist name", "artist_name"])
    : 1;
  const albumIdx = looksLikeHeader ? headerIndex(headers, ["album", "album name", "album_name"]) : 2;
  const durationIdx = looksLikeHeader
    ? headerIndex(headers, ["duration", "duration_ms", "length", "time"])
    : -1;
  const isrcIdx = looksLikeHeader ? headerIndex(headers, ["isrc"]) : -1;

  return rows.flatMap((line, index) => {
    const cells = splitCsvLine(line);
    const title = (titleIdx >= 0 ? cells[titleIdx] : cells[0])?.trim();
    if (!title) return [];
    const artist = (artistIdx >= 0 ? cells[artistIdx] : cells[1])?.trim() ?? "";
    const album = albumIdx >= 0 ? cells[albumIdx]?.trim() : undefined;
    const durationMs = durationIdx >= 0 ? parseDurationToMs(cells[durationIdx]) : undefined;
    const isrc = isrcIdx >= 0 ? cells[isrcIdx]?.trim() : undefined;
    return [
      {
        id: slugId("csv", index, title, artist),
        title,
        artist,
        album: album || undefined,
        durationMs,
        isrc: isrc || undefined,
      },
    ];
  });
}
