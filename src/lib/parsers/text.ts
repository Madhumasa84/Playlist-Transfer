import { parseArtistTitle, slugId } from "../normalize";
import type { Track } from "../types";

export function parseTextList(content: string): Track[] {
  return content
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\d+[\).\]]\s*/, "").trim())
    .filter((line) => line && !line.startsWith("#"))
    .map((line, index) => {
      const parsed = parseArtistTitle(line);
      return {
        id: slugId("text", index, parsed.title, parsed.artist),
        title: parsed.title,
        artist: parsed.artist,
      };
    });
}
