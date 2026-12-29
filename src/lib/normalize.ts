const FEAT_PATTERN =
  /\s+(?:feat\.?|ft\.?|featuring|with)\s+.+$/i;

const NOISE_PATTERN =
  /\b(?:official(?:\s+music)?\s+video|official\s+audio|official\s+lyric(?:s)?(?:\s+video)?|lyric(?:s)?(?:\s+video)?|audio|visuali[sz]er|hd|hq|4k|remaster(?:ed)?(?:\s+\d{4})?|radio\s+edit|single\s+version|album\s+version|explicit|clean)\b/gi;

export function stripDiacritics(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}+/gu, "");
}

export function normalizeText(value: string): string {
  return stripDiacritics(value)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeTitle(value: string): string {
  const withoutBrackets = value
    .replace(/\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(FEAT_PATTERN, " ")
    .replace(NOISE_PATTERN, " ");
  return normalizeText(withoutBrackets);
}

export function normalizeArtist(value: string): string {
  const primary = value
    .split(/\s*(?:,|&|\/| x | vs\.? )\s*/i)[0]
    ?.replace(FEAT_PATTERN, " ") ?? value;
  return normalizeText(primary.replace(FEAT_PATTERN, " "));
}

export function tokenize(value: string): string[] {
  return normalizeText(value).split(" ").filter(Boolean);
}

export function parseArtistTitle(line: string): { artist: string; title: string } {
  const trimmed = line.trim();
  const separators = [" - ", " – ", " — ", " | "];
  for (const separator of separators) {
    const index = trimmed.indexOf(separator);
    if (index > 0) {
      return {
        artist: trimmed.slice(0, index).trim(),
        title: trimmed.slice(index + separator.length).trim(),
      };
    }
  }
  return { artist: "", title: trimmed };
}

export function parseDurationToMs(value: string | number | undefined): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value === "number" && Number.isFinite(value)) {
    return value > 10_000 ? Math.round(value) : Math.round(value * 1000);
  }
  const raw = String(value).trim();
  if (!raw) return undefined;
  if (/^\d+(\.\d+)?$/.test(raw)) {
    const numeric = Number(raw);
    return numeric > 10_000 ? Math.round(numeric) : Math.round(numeric * 1000);
  }
  const parts = raw.split(":").map((part) => Number(part));
  if (parts.some((part) => !Number.isFinite(part))) return undefined;
  if (parts.length === 2) return Math.round((parts[0] * 60 + parts[1]) * 1000);
  if (parts.length === 3) {
    return Math.round((parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000);
  }
  return undefined;
}

export function formatDuration(durationMs?: number): string {
  if (!durationMs || durationMs < 0) return "—";
  const totalSeconds = Math.round(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function slugId(prefix: string, index: number, title: string, artist: string): string {
  const base = normalizeText(`${artist} ${title}`).replace(/\s+/g, "-").slice(0, 40);
  return `${prefix}-${index}-${base || "track"}`;
}
