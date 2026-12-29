export const PLATFORM_IDS = [
  "spotify",
  "youtube",
  "apple",
  "deezer",
  "soundcloud",
  "tidal",
  "amazon",
] as const;

export type PlatformId = (typeof PLATFORM_IDS)[number];

export type SourceKind = PlatformId | "file" | "sample" | "text";

export type MatchConfidence = "exact" | "high" | "medium" | "unmatched";

export interface Track {
  id: string;
  title: string;
  artist: string;
  album?: string;
  durationMs?: number;
  isrc?: string;
  sourceUrl?: string;
  artworkUrl?: string;
}

export interface Playlist {
  title: string;
  description?: string;
  artworkUrl?: string;
  source: SourceKind;
  sourceUrl?: string;
  owner?: string;
  tracks: Track[];
  truncated?: boolean;
  notice?: string;
}

export interface MatchCandidate {
  title: string;
  artist: string;
  album?: string;
  durationMs?: number;
  url: string;
  platform: PlatformId;
  externalId?: string;
  artworkUrl?: string;
  score: number;
  confirmedOnDestination: boolean;
}

export interface TrackMatch {
  source: Track;
  selected: boolean;
  confidence: MatchConfidence;
  score: number;
  best: MatchCandidate | null;
  alternatives: MatchCandidate[];
}

export interface TransferRecord {
  id: string;
  createdAt: string;
  playlistTitle: string;
  source: SourceKind;
  destination: PlatformId;
  trackCount: number;
  matchedCount: number;
  shareId?: string;
}

export interface SharePayload {
  playlistTitle: string;
  source: SourceKind;
  destination: PlatformId;
  createdAt: string;
  artworkUrl?: string;
  tracks: Array<{
    title: string;
    artist: string;
    confidence: MatchConfidence;
    url?: string;
    selected: boolean;
  }>;
  youtubeQueueUrls?: string[];
}

export function isPlatformId(value: string): value is PlatformId {
  return (PLATFORM_IDS as readonly string[]).includes(value);
}
