import { ImportError, safeFetch } from "../http";
import { MAX_TRACKS } from "../limits";
import { slugId } from "../normalize";
import type { Playlist, Track } from "../types";

interface AppleItem {
  title?: string;
  artistName?: string;
  duration?: number;
  artwork?: { url?: string; dictionary?: { url?: string } };
}

function artworkUrl(item: AppleItem): string | undefined {
  const raw = item.artwork?.url ?? item.artwork?.dictionary?.url;
  if (!raw) return undefined;
  return raw.replace("{w}", "300").replace("{h}", "300").replace("{f}", "jpg");
}

export async function importApplePlaylist(playlistId: string, storefront = "us"): Promise<Playlist> {
  const page = await safeFetch(
    `https://music.apple.com/${storefront}/playlist/${encodeURIComponent(playlistId)}`,
  );
  if (page.status === 404) throw new ImportError("That Apple Music playlist was not found or is private.", 404);
  if (page.status >= 400) throw new ImportError("Apple Music could not open that playlist.", 502);

  const match = page.body.match(
    /<script[^>]*id="serialized-server-data"[^>]*>(.*?)<\/script>/,
  );
  if (!match) {
    throw new ImportError("Apple Music did not return a public track list for that playlist.", 502);
  }

  let payload: {
    data?: Array<{
      data?: {
        seoData?: { pageTitle?: string };
        sections?: Array<{ id?: string; items?: AppleItem[]; description?: string }>;
      };
    }>;
  };
  try {
    payload = JSON.parse(match[1]) as typeof payload;
  } catch {
    throw new ImportError("Apple Music returned playlist data we could not read.", 502);
  }

  const pageData = payload.data?.[0]?.data;
  const sections = pageData?.sections ?? [];
  const header = sections.find((section) => section.id?.includes("playlist-detail-header"));
  const trackSection = sections.find((section) => section.id?.includes("track-list"));
  const items = trackSection?.items ?? [];
  const tracks: Track[] = items.slice(0, MAX_TRACKS).flatMap((item, index) => {
    if (!item.title) return [];
    return [
      {
        id: slugId("apple", index, item.title, item.artistName ?? ""),
        title: item.title,
        artist: item.artistName ?? "",
        durationMs: item.duration,
        artworkUrl: artworkUrl(item),
      },
    ];
  });

  if (tracks.length === 0) {
    throw new ImportError("This Apple Music playlist looks private, empty, or unavailable.", 403);
  }

  const title =
    header?.items?.[0]?.title ||
    pageData?.seoData?.pageTitle?.replace(/\s+-\s+Playlist.*$/i, "") ||
    "Apple Music playlist";

  return {
    title,
    source: "apple",
    sourceUrl: `https://music.apple.com/${storefront}/playlist/${playlistId}`,
    artworkUrl: tracks[0]?.artworkUrl,
    tracks,
    truncated: items.length >= MAX_TRACKS,
    notice:
      items.length >= 100
        ? "Apple Music’s public page may list only the first batch of tracks."
        : undefined,
  };
}
