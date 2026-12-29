import { describe, expect, it } from "vitest";
import { detectPlaylistUrl } from "../src/lib/detect-url";
import { exportCsv, exportM3u } from "../src/lib/export";
import { youtubeQueueUrls } from "../src/lib/links";
import { normalizeArtist, normalizeTitle } from "../src/lib/normalize";
import { confidenceFor, scoreCandidate } from "../src/lib/score";
import { isAllowedHost } from "../src/lib/safe-url";
import type { Track, TrackMatch } from "../src/lib/types";

const source: Track = {
  id: "1",
  title: "One More Time",
  artist: "Daft Punk",
  durationMs: 320000,
};

describe("matching engine", () => {
  it("normalizes titles and featured artists", () => {
    expect(normalizeTitle("One More Time (Official Video)")).toBe("one more time");
    expect(normalizeArtist("Daft Punk feat. Romanthony")).toBe("daft punk");
  });

  it("scores an exact recording highly", () => {
    const score = scoreCandidate(source, {
      title: "One More Time",
      artist: "Daft Punk",
      durationMs: 320357,
    });
    expect(score).toBeGreaterThan(0.9);
    expect(confidenceFor(score, source, { title: "One More Time", artist: "Daft Punk", durationMs: 320357 })).toBe(
      "exact",
    );
  });

  it("prefers the studio recording over a live version", () => {
    const studio = scoreCandidate(source, {
      title: "One More Time",
      artist: "Daft Punk",
      durationMs: 320000,
    });
    const live = scoreCandidate(source, {
      title: "One More Time (Live)",
      artist: "Daft Punk",
      durationMs: 320000,
    });
    expect(studio).toBeGreaterThan(live);
  });

  it("marks unrelated songs as unmatched", () => {
    const candidate = { title: "Yesterday", artist: "The Beatles", durationMs: 125000 };
    const score = scoreCandidate(source, candidate);
    expect(confidenceFor(score, source, candidate)).toBe("unmatched");
  });
});

describe("urls and exports", () => {
  it("detects public playlist links", () => {
    expect(detectPlaylistUrl("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M")?.platform).toBe("spotify");
    expect(detectPlaylistUrl("https://www.youtube.com/playlist?list=PL4fGSI1pDJn6jXS_Tv_N9B8Z0HTRVJE0m")?.id).toBe(
      "PL4fGSI1pDJn6jXS_Tv_N9B8Z0HTRVJE0m",
    );
    expect(detectPlaylistUrl("https://music.apple.com/us/playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb")?.platform).toBe(
      "apple",
    );
    expect(detectPlaylistUrl("https://www.deezer.com/playlist/908622995")?.id).toBe("908622995");
    expect(detectPlaylistUrl("https://soundcloud.com/lofi_chill/sets/lofi-chill")?.platform).toBe("soundcloud");
  });

  it("rejects unknown hosts in the fetch allowlist", () => {
    expect(isAllowedHost("open.spotify.com")).toBe(true);
    expect(isAllowedHost("127.0.0.1")).toBe(false);
    expect(isAllowedHost("evil.example")).toBe(false);
  });

  it("builds YouTube queue links and export files", () => {
    expect(youtubeQueueUrls(["dQw4w9wgGcQ", "oRdxUFDoQe0"])[0]).toContain("watch_videos?video_ids=");
    const matches: TrackMatch[] = [
      {
        source,
        selected: true,
        confidence: "exact",
        score: 0.99,
        best: {
          title: "One More Time",
          artist: "Daft Punk",
          url: "https://www.youtube.com/watch?v=FGBhQbmPwH8",
          platform: "youtube",
          score: 0.99,
          confirmedOnDestination: true,
        },
        alternatives: [],
      },
    ];
    expect(exportCsv(matches, "youtube")).toContain("One More Time");
    expect(exportM3u("Sample", matches)).toContain("#EXTM3U");
  });
});
