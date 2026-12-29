import { ImportError, extractJsonAssignment, safeFetch, safeJson } from "../http";
import { MAX_TRACKS } from "../limits";
import { parseArtistTitle, parseDurationToMs, slugId } from "../normalize";
import type { Playlist, Track } from "../types";

interface Lockup {
  contentId?: string;
  metadata?: {
    lockupMetadataViewModel?: {
      title?: { content?: string };
      metadata?: {
        contentMetadataViewModel?: {
          metadataRows?: Array<{ metadataParts?: Array<{ text?: { content?: string } }> }>;
        };
      };
    };
  };
  contentImage?: {
    thumbnailViewModel?: {
      overlays?: Array<{
        thumbnailBottomOverlayViewModel?: {
          badges?: Array<{ thumbnailBadgeViewModel?: { text?: string } }>;
        };
      }>;
    };
  };
}

function walk(value: unknown, visit: (node: Record<string, unknown>) => void) {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) walk(item, visit);
    return;
  }
  const node = value as Record<string, unknown>;
  visit(node);
  for (const child of Object.values(node)) walk(child, visit);
}

function durationFromLockup(lockup: Lockup): number | undefined {
  const overlays = lockup.contentImage?.thumbnailViewModel?.overlays ?? [];
  for (const overlay of overlays) {
    const badges = overlay.thumbnailBottomOverlayViewModel?.badges ?? [];
    for (const badge of badges) {
      const text = badge.thumbnailBadgeViewModel?.text;
      if (text && /^\d+:\d+/.test(text)) return parseDurationToMs(text);
    }
  }
  return undefined;
}

function artistFromLockup(lockup: Lockup): string {
  const rows =
    lockup.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows ?? [];
  for (const row of rows) {
    const text = row.metadataParts?.[0]?.text?.content?.trim();
    if (text && !/^\d/.test(text) && !/views|watching/i.test(text)) return text;
  }
  return "";
}

function tracksFromData(data: unknown): Track[] {
  const tracks: Track[] = [];
  const seen = new Set<string>();
  walk(data, (node) => {
    const lockup = node.lockupViewModel as Lockup | undefined;
    if (lockup?.contentId && !seen.has(lockup.contentId)) {
      const rawTitle = lockup.metadata?.lockupMetadataViewModel?.title?.content?.trim();
      if (!rawTitle) return;
      seen.add(lockup.contentId);
      const parsed = parseArtistTitle(rawTitle);
      const channel = artistFromLockup(lockup);
      tracks.push({
        id: lockup.contentId,
        title: parsed.artist ? parsed.title : rawTitle,
        artist: parsed.artist || channel,
        durationMs: durationFromLockup(lockup),
        sourceUrl: `https://www.youtube.com/watch?v=${lockup.contentId}`,
        artworkUrl: `https://i.ytimg.com/vi/${lockup.contentId}/hqdefault.jpg`,
      });
    }

    const renderer = node.playlistVideoRenderer as
      | {
          videoId?: string;
          title?: { simpleText?: string; runs?: Array<{ text: string }> };
          shortBylineText?: { runs?: Array<{ text: string }> };
          lengthSeconds?: string;
        }
      | undefined;
    if (renderer?.videoId && !seen.has(renderer.videoId)) {
      const rawTitle =
        renderer.title?.simpleText ?? renderer.title?.runs?.map((run) => run.text).join("") ?? "";
      if (!rawTitle) return;
      seen.add(renderer.videoId);
      const parsed = parseArtistTitle(rawTitle);
      tracks.push({
        id: renderer.videoId,
        title: parsed.artist ? parsed.title : rawTitle,
        artist: parsed.artist || renderer.shortBylineText?.runs?.[0]?.text || "",
        durationMs: renderer.lengthSeconds ? Number(renderer.lengthSeconds) * 1000 : undefined,
        sourceUrl: `https://www.youtube.com/watch?v=${renderer.videoId}`,
        artworkUrl: `https://i.ytimg.com/vi/${renderer.videoId}/hqdefault.jpg`,
      });
    }

    const music = node.musicResponsiveListItemRenderer as
      | {
          playlistItemData?: { videoId?: string };
          flexColumns?: Array<{
            musicResponsiveListItemFlexColumnRenderer?: {
              text?: { runs?: Array<{ text: string }> };
            };
          }>;
        }
      | undefined;
    const videoId = music?.playlistItemData?.videoId;
    if (videoId && !seen.has(videoId)) {
      const title = music?.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs
        ?.map((run) => run.text)
        .join("")
        .trim();
      const artist = music?.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs
        ?.map((run) => run.text)
        .join("")
        .trim();
      if (!title) return;
      seen.add(videoId);
      tracks.push({
        id: videoId,
        title,
        artist: artist ?? "",
        sourceUrl: `https://www.youtube.com/watch?v=${videoId}`,
        artworkUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      });
    }
  });
  return tracks;
}

function continuationToken(data: unknown): string | null {
  let token: string | null = null;
  walk(data, (node) => {
    const command = node.continuationCommand as { token?: string } | undefined;
    if (!token && command?.token) token = command.token;
  });
  return token;
}

function playlistTitle(data: unknown, fallback: string): string {
  let title = fallback;
  walk(data, (node) => {
    const meta = node.playlistMetadataRenderer as { title?: string } | undefined;
    if (meta?.title) title = meta.title;
    const header = node.pageHeaderViewModel as { title?: { dynamicTextViewModel?: { text?: { content?: string } } } } | undefined;
    const headerTitle = header?.title?.dynamicTextViewModel?.text?.content;
    if (headerTitle) title = headerTitle;
  });
  return title;
}

async function browsePlaylist(listId: string, music = false): Promise<unknown> {
  const host = music ? "https://music.youtube.com" : "https://www.youtube.com";
  return safeJson(`${host}/youtubei/v1/browse?prettyPrint=false`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      context: {
        client: {
          clientName: music ? "WEB_REMIX" : "WEB",
          clientVersion: music ? "1.20241201.01.00" : "2.20241201.00.00",
        },
      },
      browseId: `VL${listId}`,
    }),
  });
}

async function browseContinuation(token: string): Promise<unknown> {
  return safeJson("https://www.youtube.com/youtubei/v1/browse?prettyPrint=false", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      context: { client: { clientName: "WEB", clientVersion: "2.20241201.00.00" } },
      continuation: token,
    }),
  });
}

export async function importYoutubePlaylist(listId: string): Promise<Playlist> {
  const page = await safeFetch(`https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`);
  if (page.status === 404) throw new ImportError("That YouTube playlist was not found or is private.", 404);

  let data = extractJsonAssignment(page.body, "ytInitialData");
  let tracks = data ? tracksFromData(data) : [];
  let title = data ? playlistTitle(data, "YouTube playlist") : "YouTube playlist";

  if (tracks.length === 0) {
    data = await browsePlaylist(listId, false).catch(() => browsePlaylist(listId, true));
    tracks = tracksFromData(data);
    title = playlistTitle(data, title);
  }

  let token = data ? continuationToken(data) : null;
  while (token && tracks.length < MAX_TRACKS) {
    const next = await browseContinuation(token);
    const extra = tracksFromData(next);
    const before = tracks.length;
    const seen = new Set(tracks.map((track) => track.id));
    for (const track of extra) {
      if (!seen.has(track.id)) tracks.push(track);
    }
    token = continuationToken(next);
    if (tracks.length === before) break;
  }

  tracks = tracks.slice(0, MAX_TRACKS);
  if (tracks.length === 0) {
    throw new ImportError("This YouTube playlist looks private, empty, or unavailable.", 403);
  }

  return {
    title,
    source: "youtube",
    sourceUrl: `https://www.youtube.com/playlist?list=${listId}`,
    artworkUrl: tracks[0]?.artworkUrl,
    tracks: tracks.map((track, index) => ({
      ...track,
      id: track.id || slugId("youtube", index, track.title, track.artist),
    })),
    truncated: Boolean(token),
    notice: token ? `Imported the first ${tracks.length} videos from this playlist.` : undefined,
  };
}
