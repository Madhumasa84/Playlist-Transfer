import { normalizeArtist, normalizeTitle, tokenize } from "./normalize";
import type { MatchConfidence, Track } from "./types";

export interface ScoreInput {
  title: string;
  artist: string;
  durationMs?: number;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i += 1) {
    let last = i;
    prev[0] = i + 1;
    for (let j = 0; j < b.length; j += 1) {
      const current = prev[j + 1];
      const cost = a[i] === b[j] ? 0 : 1;
      prev[j + 1] = Math.min(prev[j + 1] + 1, prev[j] + 1, last + cost);
      last = current;
    }
  }
  return prev[b.length];
}

export function stringSimilarity(a: string, b: string): number {
  if (!a && !b) return 1;
  if (!a || !b) return 0;
  if (a === b) return 1;
  const distance = levenshtein(a, b);
  return 1 - distance / Math.max(a.length, b.length);
}

export function tokenSimilarity(a: string, b: string): number {
  const left = new Set(tokenize(a));
  const right = new Set(tokenize(b));
  if (left.size === 0 && right.size === 0) return 1;
  if (left.size === 0 || right.size === 0) return 0;
  let overlap = 0;
  for (const token of left) {
    if (right.has(token)) overlap += 1;
  }
  return (2 * overlap) / (left.size + right.size);
}

export function durationScore(sourceMs?: number, candidateMs?: number): number | null {
  if (!sourceMs || !candidateMs) return null;
  const delta = Math.abs(sourceMs - candidateMs) / 1000;
  if (delta <= 3) return 1;
  if (delta <= 8) return 0.75;
  if (delta <= 15) return 0.4;
  if (delta <= 30) return 0.15;
  return 0;
}

const VERSION_MARKERS = ["live", "cover", "karaoke", "remix", "instrumental", "nightcore", "sped up", "slowed"];

function versionPenalty(sourceTitle: string, candidateTitle: string): number {
  const source = sourceTitle.toLowerCase();
  const candidate = candidateTitle.toLowerCase();
  let penalty = 0;
  for (const marker of VERSION_MARKERS) {
    if (candidate.includes(marker) && !source.includes(marker)) penalty += 0.12;
  }
  return Math.min(penalty, 0.3);
}

export function scoreCandidate(source: ScoreInput, candidate: ScoreInput): number {
  const title = Math.max(
    stringSimilarity(normalizeTitle(source.title), normalizeTitle(candidate.title)),
    tokenSimilarity(normalizeTitle(source.title), normalizeTitle(candidate.title)),
  );
  const artist = Math.max(
    stringSimilarity(normalizeArtist(source.artist), normalizeArtist(candidate.artist)),
    tokenSimilarity(normalizeArtist(source.artist || source.title), normalizeArtist(candidate.artist)),
  );
  const duration = durationScore(source.durationMs, candidate.durationMs);

  const base = duration === null ? title * 0.62 + artist * 0.38 : title * 0.5 + artist * 0.32 + duration * 0.18;
  return Math.max(0, base - versionPenalty(source.title, candidate.title));
}

export function confidenceFor(score: number, source: Track, candidate: ScoreInput): MatchConfidence {
  const title = Math.max(
    stringSimilarity(normalizeTitle(source.title), normalizeTitle(candidate.title)),
    tokenSimilarity(normalizeTitle(source.title), normalizeTitle(candidate.title)),
  );
  const artist = source.artist
    ? Math.max(
        stringSimilarity(normalizeArtist(source.artist), normalizeArtist(candidate.artist)),
        tokenSimilarity(normalizeArtist(source.artist), normalizeArtist(candidate.artist)),
      )
    : 0.7;
  const duration = durationScore(source.durationMs, candidate.durationMs);

  if (title >= 0.92 && artist >= 0.86 && (duration === null || duration >= 0.75) && score >= 0.9) {
    return "exact";
  }
  if (score >= 0.78 && title >= 0.74 && artist >= 0.55) return "high";
  if (score >= 0.55 && title >= 0.5) return "medium";
  return "unmatched";
}

export function rankCandidates<T extends ScoreInput>(
  source: Track,
  candidates: T[],
): Array<T & { score: number }> {
  return candidates
    .map((candidate) => ({ ...candidate, score: scoreCandidate(source, candidate) }))
    .sort((a, b) => b.score - a.score);
}
