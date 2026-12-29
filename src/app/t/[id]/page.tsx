import Link from "next/link";
import { notFound } from "next/navigation";
import { platformName } from "@/lib/platforms";
import { loadShare } from "@/lib/share";

export const runtime = "nodejs";

export default async function TransferPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const payload = await loadShare(id);
  if (!payload) notFound();

  const selected = payload.tracks.filter((track) => track.selected);

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-4 py-8 sm:px-6">
      <p className="text-xs uppercase tracking-[0.28em] text-[var(--copper)]">Playlist Bridge</p>
      <h1 className="mt-2 font-serif text-4xl">{payload.playlistTitle}</h1>
      <p className="mt-2 text-sm text-[var(--muted)]">
        {payload.source} → {platformName(payload.destination)} · {selected.length} tracks
      </p>

      {payload.youtubeQueueUrls?.length ? (
        <div className="mt-5 flex flex-wrap gap-2">
          {payload.youtubeQueueUrls.map((url, index) => (
            <a
              key={url}
              href={url}
              target="_blank"
              rel="noreferrer"
              className="rounded-full bg-[var(--copper)] px-4 py-2 text-sm text-[#1a120c]"
            >
              Open YouTube queue {payload.youtubeQueueUrls!.length > 1 ? index + 1 : ""}
            </a>
          ))}
        </div>
      ) : null}

      <ul className="mt-6 space-y-3">
        {selected.map((track, index) => (
          <li key={`${track.title}-${index}`} className="rounded-2xl border border-[var(--line)] bg-[var(--bg-raise)] p-4">
            <p className="font-medium">
              {track.artist} — {track.title}
            </p>
            <p className="mt-1 text-xs uppercase tracking-[0.14em] text-[var(--muted)]">{track.confidence}</p>
            {track.url ? (
              <a href={track.url} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm text-[var(--copper)]">
                Open on {platformName(payload.destination)}
              </a>
            ) : null}
          </li>
        ))}
      </ul>

      <Link href="/" className="mt-8 inline-block text-sm text-[var(--muted)]">
        Transfer another playlist
      </Link>
    </main>
  );
}
