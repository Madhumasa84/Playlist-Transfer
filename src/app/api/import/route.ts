import { NextResponse } from "next/server";
import { ImportError } from "@/lib/http";
import { importFromUrl, importSamplePlaylist } from "@/lib/importers";
import { MAX_TRACKS, MAX_UPLOAD_BYTES } from "@/lib/limits";
import { detectFileFormat, parsePlaylistFile, type FileFormat } from "@/lib/parsers";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import type { Playlist } from "@/lib/types";

export const runtime = "nodejs";

function jsonError(error: unknown) {
  if (error instanceof ImportError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  return NextResponse.json({ error: "Could not import that playlist." }, { status: 500 });
}

function filePlaylist(title: string | undefined, tracks: Playlist["tracks"], source: Playlist["source"]): Playlist {
  if (tracks.length === 0) {
    throw new ImportError("No tracks were found in that file or list.");
  }
  return {
    title: title || "Imported playlist",
    source,
    tracks: tracks.slice(0, MAX_TRACKS),
    truncated: tracks.length > MAX_TRACKS,
    notice: tracks.length > MAX_TRACKS ? `Imported the first ${MAX_TRACKS} tracks.` : undefined,
  };
}

export async function POST(request: Request) {
  if (!rateLimit(`import:${clientKey(request)}`, 20, 60_000)) {
    return NextResponse.json({ error: "Too many imports. Wait a moment and try again." }, { status: 429 });
  }

  try {
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) throw new ImportError("Choose a playlist file to upload.");
      if (file.size > MAX_UPLOAD_BYTES) throw new ImportError("That file is too large.", 413);
      const content = await file.text();
      const format = detectFileFormat(file.name, content);
      const parsed = parsePlaylistFile(content, format);
      return NextResponse.json(filePlaylist(parsed.title || file.name.replace(/\.[^.]+$/, ""), parsed.tracks, "file"));
    }

    const body = (await request.json()) as {
      url?: string;
      sample?: boolean;
      format?: FileFormat;
      content?: string;
      title?: string;
    };

    if (body.sample) return NextResponse.json(importSamplePlaylist());
    if (body.url) return NextResponse.json(await importFromUrl(body.url));
    if (body.content) {
      const detected = detectFileFormat("paste.txt", body.content);
      const format = body.format && body.format !== "text" ? body.format : detected;
      const parsed = parsePlaylistFile(body.content, format);
      return NextResponse.json(
        filePlaylist(body.title || parsed.title, parsed.tracks, format === "text" ? "text" : "file"),
      );
    }
    throw new ImportError("Paste a playlist URL, upload a file, or try the sample.");
  } catch (error) {
    return jsonError(error);
  }
}
