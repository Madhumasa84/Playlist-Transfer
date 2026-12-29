import { parseCsv } from "./csv";
import { parseJsonPlaylist } from "./json";
import { parseM3u } from "./m3u";
import { parseTextList } from "./text";
import type { Track } from "../types";

export type FileFormat = "csv" | "json" | "m3u" | "text";

export function detectFileFormat(filename: string, content: string): FileFormat {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".tsv")) return "csv";
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".m3u") || lower.endsWith(".m3u8")) return "m3u";
  const trimmed = content.trim();
  if (trimmed.startsWith("#EXTM3U") || trimmed.startsWith("#EXTINF")) return "m3u";
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) return "json";
  if (trimmed.includes(",") && /title|artist|track/i.test(trimmed.split("\n")[0] ?? "")) return "csv";
  return "text";
}

export function parsePlaylistFile(
  content: string,
  format: FileFormat,
): { title?: string; tracks: Track[] } {
  switch (format) {
    case "csv":
      return { tracks: parseCsv(content) };
    case "json":
      return parseJsonPlaylist(content);
    case "m3u":
      return { tracks: parseM3u(content) };
    case "text":
      return { tracks: parseTextList(content) };
  }
}

export { parseCsv, parseJsonPlaylist, parseM3u, parseTextList };
