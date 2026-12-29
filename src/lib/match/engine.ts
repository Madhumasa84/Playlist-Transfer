import { destinationSearchUrl } from "../links";
import { confidenceFor, rankCandidates } from "../score";
import type { MatchCandidate, PlatformId, Track, TrackMatch } from "../types";
import {
  canonicalCandidates,
  lookupDeezerIsrc,
  searchDestination,
  searchLinkCandidate,
} from "./search";

function queryFor(track: Track): string {
  return [track.artist, track.title].filter(Boolean).join(" ");
}

function withDestinationUrl(
  candidate: MatchCandidate,
  platform: PlatformId,
  track: Track,
): MatchCandidate {
  if (candidate.platform === platform && candidate.confirmedOnDestination) return candidate;
  return {
    ...candidate,
    platform,
    url: destinationSearchUrl(platform, {
      title: candidate.title || track.title,
      artist: candidate.artist || track.artist,
    }),
    confirmedOnDestination: false,
  };
}

export async function matchTrack(track: Track, destination: PlatformId): Promise<TrackMatch> {
  const query = queryFor(track);
  const destinationHits = await searchDestination(destination, query).catch(() => []);
  let pool = destinationHits;

  if (track.isrc && destination === "deezer") {
    const exact = await lookupDeezerIsrc(track.isrc);
    if (exact) pool = [exact, ...pool];
  }

  if (pool.length === 0) {
    const canonical = await canonicalCandidates(track);
    pool = canonical.map((candidate) => withDestinationUrl(candidate, destination, track));
  }

  const ranked = rankCandidates(track, pool).slice(0, 6);
  const bestRaw = ranked[0];
  if (!bestRaw || bestRaw.score < 0.45) {
    const fallback = searchLinkCandidate(destination, track, bestRaw?.score ?? 0);
    return {
      source: track,
      selected: true,
      confidence: "unmatched",
      score: bestRaw?.score ?? 0,
      best: fallback,
      alternatives: ranked,
    };
  }

  const confidence = confidenceFor(bestRaw.score, track, bestRaw);
  const best =
    bestRaw.confirmedOnDestination || destinationHits.length > 0
      ? bestRaw
      : withDestinationUrl(bestRaw, destination, track);

  return {
    source: track,
    selected: confidence !== "unmatched",
    confidence,
    score: bestRaw.score,
    best: confidence === "unmatched" ? searchLinkCandidate(destination, track, bestRaw.score) : best,
    alternatives: ranked,
  };
}

export async function matchTracks(tracks: Track[], destination: PlatformId): Promise<TrackMatch[]> {
  const matches: TrackMatch[] = [];
  const concurrency = 4;
  for (let i = 0; i < tracks.length; i += concurrency) {
    const slice = tracks.slice(i, i + concurrency);
    const batch = await Promise.all(slice.map((track) => matchTrack(track, destination)));
    matches.push(...batch);
  }
  return matches;
}

export async function searchAlternatives(
  query: string,
  destination: PlatformId,
  source: Track,
): Promise<MatchCandidate[]> {
  const destinationHits = await searchDestination(destination, query).catch(() => []);
  const pool =
    destinationHits.length > 0
      ? destinationHits
      : (await canonicalCandidates({ ...source, title: query, artist: source.artist })).map((candidate) =>
          withDestinationUrl(candidate, destination, source),
        );
  return rankCandidates(source, pool).slice(0, 8);
}
