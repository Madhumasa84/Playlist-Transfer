import { parseDurationToMs, slugId } from "../normalize";
import type { Track } from "../types";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readString(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number") return String(value);
  }
  return "";
}

function extractItems(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  const record = asRecord(payload);
  if (!record) return [];
  for (const key of ["tracks", "items", "songs", "playlist"]) {
    const value = record[key];
    if (Array.isArray(value)) return value;
    const nested = asRecord(value);
    if (nested && Array.isArray(nested.items)) return nested.items;
    if (nested && Array.isArray(nested.tracks)) return nested.tracks;
  }
  return [];
}

export function parseJsonPlaylist(content: string): { title?: string; tracks: Track[] } {
  const payload = JSON.parse(content) as unknown;
  const record = asRecord(payload);
  const title =
    record && typeof record.title === "string"
      ? record.title
      : record && typeof record.name === "string"
        ? record.name
        : undefined;

  const tracks = extractItems(payload).flatMap((item, index) => {
    if (typeof item === "string") {
      const titleText = item.trim();
      if (!titleText) return [];
      return [{ id: slugId("json", index, titleText, ""), title: titleText, artist: "" }];
    }
    const row = asRecord(item);
    if (!row) return [];
    const nestedTrack = asRecord(row.track) ?? row;
    const titleText = readString(nestedTrack, ["title", "name", "track", "song", "trackName"]);
    if (!titleText) return [];
    const artistValue = nestedTrack.artist ?? nestedTrack.artists ?? nestedTrack.artistName;
    let artist = "";
    if (typeof artistValue === "string") artist = artistValue;
    else if (Array.isArray(artistValue)) {
      artist = artistValue
        .map((entry) => (typeof entry === "string" ? entry : readString(asRecord(entry) ?? {}, ["name"])))
        .filter(Boolean)
        .join(", ");
    } else if (asRecord(artistValue)) {
      artist = readString(asRecord(artistValue)!, ["name"]);
    }
    const albumValue = nestedTrack.album;
    const album =
      typeof albumValue === "string"
        ? albumValue
        : readString(asRecord(albumValue) ?? {}, ["name", "title"]) || undefined;
    const durationMs = parseDurationToMs(
      (nestedTrack.durationMs as number | string | undefined) ??
        (nestedTrack.duration_ms as number | string | undefined) ??
        (nestedTrack.duration as number | string | undefined) ??
        (nestedTrack.trackTimeMillis as number | undefined),
    );
    const isrc = readString(nestedTrack, ["isrc"]) || undefined;
    return [
      {
        id: slugId("json", index, titleText, artist),
        title: titleText,
        artist,
        album,
        durationMs,
        isrc,
      },
    ];
  });

  return { title, tracks };
}
