import { describe, expect, it } from "vitest";
import { parseCsv } from "../src/lib/parsers/csv";
import { parseJsonPlaylist } from "../src/lib/parsers/json";
import { parseM3u } from "../src/lib/parsers/m3u";
import { parseTextList } from "../src/lib/parsers/text";
import { detectFileFormat, parsePlaylistFile } from "../src/lib/parsers";

describe("playlist parsers", () => {
  it("parses CSV with headers", () => {
    const tracks = parseCsv("title,artist,album,duration\nOne More Time,Daft Punk,Discovery,5:20\n");
    expect(tracks).toHaveLength(1);
    expect(tracks[0]?.title).toBe("One More Time");
    expect(tracks[0]?.artist).toBe("Daft Punk");
    expect(tracks[0]?.durationMs).toBe(320000);
  });

  it("parses JSON track arrays and nested Spotify-like items", () => {
    const parsed = parseJsonPlaylist(
      JSON.stringify({
        name: "Road",
        tracks: [{ title: "Dreams", artist: "Fleetwood Mac", durationMs: 257000 }],
      }),
    );
    expect(parsed.title).toBe("Road");
    expect(parsed.tracks[0]?.artist).toBe("Fleetwood Mac");
  });

  it("parses M3U and M3U8 extinf lines", () => {
    const tracks = parseM3u("#EXTM3U\n#EXTINF:225,a-ha - Take On Me\nhttps://example.com/take.mp3\n");
    expect(tracks[0]?.title).toBe("Take On Me");
    expect(tracks[0]?.artist).toBe("a-ha");
    expect(tracks[0]?.durationMs).toBe(225000);
  });

  it("parses plain Artist - Track lists", () => {
    const tracks = parseTextList("1. Queen - Bohemian Rhapsody\nNirvana - Smells Like Teen Spirit\n");
    expect(tracks).toHaveLength(2);
    expect(tracks[0]?.artist).toBe("Queen");
    expect(tracks[1]?.title).toBe("Smells Like Teen Spirit");
  });

  it("detects formats from filenames and content", () => {
    expect(detectFileFormat("list.m3u8", "")).toBe("m3u");
    expect(detectFileFormat("paste.txt", "#EXTM3U\n")).toBe("m3u");
    expect(parsePlaylistFile('[{"title":"Redbone","artist":"Childish Gambino"}]', "json").tracks).toHaveLength(1);
  });
});
