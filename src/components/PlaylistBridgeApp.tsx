"use client";

import { useEffect, useMemo, useState } from "react";
import { downloadText } from "@/lib/download";
import { exportCsv, exportJson, exportM3u } from "@/lib/export";
import { loadHistory, saveHistory } from "@/lib/history";
import { youtubeQueueUrls } from "@/lib/links";
import { formatDuration } from "@/lib/normalize";
import { PLATFORMS, platformShortName } from "@/lib/platforms";
import type {
  MatchCandidate,
  MatchConfidence,
  PlatformId,
  Playlist,
  TrackMatch,
  TransferRecord,
} from "@/lib/types";

type Step = "import" | "destination" | "matching" | "review" | "done";

const CONFIDENCE_LABEL: Record<MatchConfidence, string> = {
  exact: "Exact",
  high: "High",
  medium: "Medium",
  unmatched: "Unmatched",
};

async function readError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string };
    return data.error || "Something went wrong.";
  } catch {
    return "Something went wrong.";
  }
}

export function PlaylistBridgeApp() {
  const [step, setStep] = useState<Step>("import");
  const [url, setUrl] = useState("");
  const [paste, setPaste] = useState("");
  const [playlist, setPlaylist] = useState<Playlist | null>(null);
  const [destination, setDestination] = useState<PlatformId>("youtube");
  const [matches, setMatches] = useState<TrackMatch[]>([]);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<"all" | MatchConfidence>("all");
  const [history, setHistory] = useState<TransferRecord[]>([]);
  const [sharePath, setSharePath] = useState("");
  const [oauth, setOauth] = useState({ spotify: false, youtube: false });
  const [session, setSession] = useState<{ connected: boolean; provider: string | null }>({
    connected: false,
    provider: null,
  });
  const [createdUrl, setCreatedUrl] = useState("");
  const [swapIndex, setSwapIndex] = useState<number | null>(null);
  const [swapQuery, setSwapQuery] = useState("");
  const [swapResults, setSwapResults] = useState<MatchCandidate[]>([]);

  useEffect(() => {
    setHistory(loadHistory());
    fetch("/api/oauth/status")
      .then((response) => response.json())
      .then(setOauth)
      .catch(() => undefined);
    fetch("/api/oauth/session")
      .then((response) => response.json())
      .then(setSession)
      .catch(() => undefined);
  }, []);

  const counts = useMemo(() => {
    return matches.reduce(
      (acc, match) => {
        acc[match.confidence] += 1;
        if (match.selected) acc.selected += 1;
        return acc;
      },
      { exact: 0, high: 0, medium: 0, unmatched: 0, selected: 0 },
    );
  }, [matches]);

  const visible = matches
    .map((match, index) => ({ match, index }))
    .filter(({ match }) => filter === "all" || match.confidence === filter);

  const queueUrls = useMemo(() => {
    if (destination !== "youtube") return [];
    return youtubeQueueUrls(
      matches.filter((match) => match.selected && match.best?.externalId).map((match) => match.best!.externalId!),
    );
  }, [destination, matches]);

  async function importPlaylist(payload: Record<string, unknown> | FormData) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/import", {
        method: "POST",
        body: payload instanceof FormData ? payload : JSON.stringify(payload),
        headers: payload instanceof FormData ? undefined : { "content-type": "application/json" },
      });
      if (!response.ok) throw new Error(await readError(response));
      const data = (await response.json()) as Playlist;
      setPlaylist(data);
      setMatches([]);
      setSharePath("");
      setCreatedUrl("");
      setStep("destination");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  }

  async function startMatching() {
    if (!playlist) return;
    setStep("matching");
    setError("");
    setProgress({ done: 0, total: playlist.tracks.length });
    const collected: TrackMatch[] = [];
    try {
      for (let i = 0; i < playlist.tracks.length; i += 8) {
        const batch = playlist.tracks.slice(i, i + 8);
        const response = await fetch("/api/match", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ tracks: batch, destination }),
        });
        if (!response.ok) throw new Error(await readError(response));
        const data = (await response.json()) as { matches: TrackMatch[] };
        collected.push(...data.matches);
        setMatches([...collected]);
        setProgress({ done: collected.length, total: playlist.tracks.length });
      }
      setStep("review");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Matching failed.");
      setStep("destination");
    }
  }

  function updateMatch(index: number, patch: Partial<TrackMatch>) {
    setMatches((current) => current.map((match, i) => (i === index ? { ...match, ...patch } : match)));
  }

  async function searchSwap() {
    if (swapIndex === null || !swapQuery.trim()) return;
    const source = matches[swapIndex]?.source;
    if (!source) return;
    const response = await fetch("/api/search", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: swapQuery, destination, source }),
    });
    if (!response.ok) {
      setError(await readError(response));
      return;
    }
    const data = (await response.json()) as { alternatives: MatchCandidate[] };
    setSwapResults(data.alternatives);
  }

  async function finishTransfer() {
    if (!playlist) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/share", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          playlistTitle: playlist.title,
          source: playlist.source,
          destination,
          artworkUrl: playlist.artworkUrl,
          tracks: matches.map((match) => ({
            title: match.best?.title ?? match.source.title,
            artist: match.best?.artist ?? match.source.artist,
            confidence: match.confidence,
            url: match.best?.url,
            selected: match.selected,
          })),
          videoIds: matches
            .filter((match) => match.selected && match.best?.externalId)
            .map((match) => match.best!.externalId),
        }),
      });
      if (!response.ok) throw new Error(await readError(response));
      const data = (await response.json()) as { path: string; id: string };
      setSharePath(data.path);
      const record: TransferRecord = {
        id: data.id,
        createdAt: new Date().toISOString(),
        playlistTitle: playlist.title,
        source: playlist.source,
        destination,
        trackCount: matches.filter((match) => match.selected).length,
        matchedCount: matches.filter((match) => match.selected && match.confidence !== "unmatched").length,
        shareId: data.id,
      };
      setHistory(saveHistory(record));
      setStep("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not finish the transfer.");
    } finally {
      setBusy(false);
    }
  }

  async function createOnDestination() {
    if (!playlist) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/transfer/create", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: playlist.title, matches }),
      });
      if (!response.ok) throw new Error(await readError(response));
      const data = (await response.json()) as { url?: string };
      setCreatedUrl(data.url ?? "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the playlist.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col overflow-x-hidden px-4 pb-24 pt-6 sm:px-6">
      <header className="mb-8 flex items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.28em] text-[var(--copper)]">Playlist Bridge</p>
          <h1 className="font-serif text-3xl leading-tight sm:text-5xl">Move the music, keep the list.</h1>
        </div>
        <div className="hidden rounded-full border border-[var(--line)] px-3 py-1 text-xs text-[var(--muted)] sm:block">
          No API keys required
        </div>
      </header>

      <ol className="mb-8 grid grid-cols-4 gap-2 text-center text-[11px] uppercase tracking-[0.16em] text-[var(--muted)] sm:text-xs">
        {["Import", "Match", "Review", "Transfer"].map((label, index) => {
          const active =
            (step === "import" && index === 0) ||
            ((step === "destination" || step === "matching") && index === 1) ||
            (step === "review" && index === 2) ||
            (step === "done" && index === 3);
          return (
            <li
              key={label}
              className={`rounded-full border px-2 py-2 ${
                active ? "border-[var(--copper)] text-[var(--ink)]" : "border-[var(--line)]"
              }`}
            >
              {label}
            </li>
          );
        })}
      </ol>

      {error ? (
        <div className="mb-5 rounded-2xl border border-[var(--rose)]/40 bg-[var(--rose)]/10 px-4 py-3 text-sm text-[var(--rose)]">
          {error}
        </div>
      ) : null}

      {step === "import" ? (
        <section className="grid min-w-0 gap-5 lg:grid-cols-[1.3fr_0.7fr]">
          <div className="min-w-0 rounded-[28px] border border-[var(--line)] bg-[var(--bg-raise)] p-5 sm:p-7">
            <h2 className="font-serif text-2xl">Start with a public playlist</h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-[var(--muted)]">
              Paste a link from Spotify, YouTube, Apple Music, Deezer, or SoundCloud. Private playlists
              cannot be read without signing in, so export those as a file instead.
            </p>
            <form
              className="mt-5 flex flex-col gap-3 sm:flex-row"
              onSubmit={(event) => {
                event.preventDefault();
                void importPlaylist({ url });
              }}
            >
              <input
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://open.spotify.com/playlist/…"
                className="min-h-12 w-full min-w-0 flex-1 rounded-2xl border border-[var(--line)] bg-[var(--bg)] px-4 text-sm outline-none focus:border-[var(--copper)]"
              />
              <button
                disabled={busy || !url.trim()}
                className="min-h-12 rounded-2xl bg-[var(--copper)] px-5 text-sm font-medium text-[#1a120c] disabled:opacity-50"
              >
                {busy ? "Reading…" : "Import link"}
              </button>
            </form>

            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <label className="flex min-h-28 min-w-0 cursor-pointer flex-col justify-center overflow-hidden rounded-2xl border border-dashed border-[var(--line)] bg-[var(--bg)] px-4 py-4 text-sm">
                <span className="font-medium">Upload CSV, JSON, or M3U</span>
                <span className="mt-1 text-[var(--muted)]">Or drop a plain track list.</span>
                <input
                  type="file"
                  accept=".csv,.json,.m3u,.m3u8,.txt"
                  className="mt-3 w-full max-w-full text-xs file:mr-3 file:rounded-full file:border-0 file:bg-[var(--bg-soft)] file:px-3 file:py-1 file:text-[var(--ink)]"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    const form = new FormData();
                    form.set("file", file);
                    void importPlaylist(form);
                  }}
                />
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={() => void importPlaylist({ sample: true })}
                className="rounded-2xl border border-[var(--line)] bg-[var(--bg-soft)] px-4 py-4 text-left"
              >
                <span className="font-medium">Try the sample playlist</span>
                <span className="mt-1 block text-sm text-[var(--muted)]">
                  Eight well-known tracks, ready to match.
                </span>
              </button>
            </div>

            <label className="mt-5 block text-sm">
              <span className="text-[var(--muted)]">Or paste Artist - Track lines, CSV, or JSON</span>
              <textarea
                value={paste}
                onChange={(event) => setPaste(event.target.value)}
                rows={5}
                className="mt-2 w-full rounded-2xl border border-[var(--line)] bg-[var(--bg)] px-4 py-3 text-sm outline-none focus:border-[var(--copper)]"
                placeholder={"Daft Punk - One More Time\nQueen - Bohemian Rhapsody"}
              />
            </label>
            <button
              type="button"
              disabled={busy || !paste.trim()}
              onClick={() => void importPlaylist({ content: paste, format: "text" })}
              className="mt-3 rounded-2xl border border-[var(--line)] px-4 py-2 text-sm disabled:opacity-50"
            >
              Import pasted list
            </button>
          </div>

          <aside className="min-w-0 space-y-4">
            <div className="groove rounded-[28px] border border-[var(--line)] bg-[var(--bg-raise)] p-5">
              <h3 className="font-serif text-xl">Works across</h3>
              <ul className="mt-4 space-y-2 text-sm">
                {PLATFORMS.map((platform) => (
                  <li key={platform.id} className="flex items-center justify-between gap-3">
                    <span>{platform.name}</span>
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: platform.accent }} />
                  </li>
                ))}
              </ul>
            </div>
            <HistoryList history={history} />
          </aside>
        </section>
      ) : null}

      {playlist && (step === "destination" || step === "matching") ? (
        <section className="rounded-[28px] border border-[var(--line)] bg-[var(--bg-raise)] p-5 sm:p-7">
          <PlaylistHeader playlist={playlist} />
          {playlist.notice ? <p className="mt-3 text-sm text-[var(--copper)]">{playlist.notice}</p> : null}
          <h2 className="mt-6 font-serif text-2xl">Where should it go?</h2>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {PLATFORMS.map((platform) => (
              <button
                key={platform.id}
                type="button"
                onClick={() => setDestination(platform.id)}
                className={`rounded-2xl border px-3 py-4 text-left text-sm ${
                  destination === platform.id
                    ? "border-[var(--copper)] bg-[var(--bg-soft)]"
                    : "border-[var(--line)]"
                }`}
              >
                {platform.shortName}
              </button>
            ))}
          </div>
          {step === "matching" ? (
            <div className="mt-6">
              <div className="h-2 overflow-hidden rounded-full bg-[var(--bg)]">
                <div
                  className="h-full bg-[var(--copper)] transition-all"
                  style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 8}%` }}
                />
              </div>
              <p className="mt-3 text-sm text-[var(--muted)]">
                Matching {progress.done} of {progress.total} tracks on {platformShortName(destination)}…
              </p>
            </div>
          ) : (
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => void startMatching()}
                className="rounded-2xl bg-[var(--copper)] px-5 py-3 text-sm font-medium text-[#1a120c]"
              >
                Match tracks
              </button>
              <button
                type="button"
                onClick={() => setStep("import")}
                className="rounded-2xl border border-[var(--line)] px-5 py-3 text-sm"
              >
                Choose another source
              </button>
            </div>
          )}
          <TrackPreview tracks={playlist.tracks} />
        </section>
      ) : null}

      {step === "review" ? (
        <section className="space-y-4">
          <div className="rounded-[28px] border border-[var(--line)] bg-[var(--bg-raise)] p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="font-serif text-2xl">Review matches</h2>
                <p className="mt-1 text-sm text-[var(--muted)]">
                  {counts.selected} selected · {counts.exact} exact · {counts.high} high · {counts.medium} medium ·{" "}
                  {counts.unmatched} unmatched
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {(["all", "exact", "high", "medium", "unmatched"] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setFilter(value)}
                    className={`rounded-full border px-3 py-1 text-xs ${
                      filter === value ? "border-[var(--copper)]" : "border-[var(--line)]"
                    }`}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            {visible.map(({ match, index }) => (
              <article
                key={match.source.id}
                className="rounded-3xl border border-[var(--line)] bg-[var(--bg-raise)] p-4"
              >
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={match.selected}
                    onChange={(event) => updateMatch(index, { selected: event.target.checked })}
                    className="mt-1 h-5 w-5 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <ConfidenceBadge confidence={match.confidence} />
                      <span className="text-xs text-[var(--muted)]">{Math.round(match.score * 100)}%</span>
                    </div>
                    <p className="mt-2 text-sm text-[var(--muted)]">
                      {match.source.artist || "Unknown artist"} — {match.source.title}
                    </p>
                    <p className="font-medium">
                      {match.best
                        ? `${match.best.artist || "Unknown artist"} — ${match.best.title}`
                        : "No close match"}
                    </p>
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      {formatDuration(match.best?.durationMs ?? match.source.durationMs)}
                      {match.best?.confirmedOnDestination ? " · found on destination" : " · search link"}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {match.best?.url ? (
                        <a
                          href={match.best.url}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-full border border-[var(--line)] px-3 py-1 text-xs"
                        >
                          Open
                        </a>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => {
                          setSwapIndex(index);
                          setSwapQuery(`${match.source.artist} ${match.source.title}`.trim());
                          setSwapResults(match.alternatives);
                        }}
                        className="rounded-full border border-[var(--line)] px-3 py-1 text-xs"
                      >
                        Alternatives
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>

          <div className="sticky bottom-3 mt-4 rounded-3xl border border-[var(--line)] bg-[var(--bg-raise)]/95 p-4 backdrop-blur">
            <button
              type="button"
              onClick={() => void finishTransfer()}
              disabled={busy || counts.selected === 0}
              className="w-full rounded-2xl bg-[var(--copper)] px-5 py-3 text-sm font-medium text-[#1a120c] disabled:opacity-50"
            >
              {busy ? "Preparing transfer…" : "Continue to transfer"}
            </button>
          </div>
        </section>
      ) : null}

      {step === "done" && playlist ? (
        <section className="rounded-[28px] border border-[var(--line)] bg-[var(--bg-raise)] p-5 sm:p-7">
          <h2 className="font-serif text-3xl">Ready to land on {platformShortName(destination)}</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">
            {counts.selected} tracks selected from {playlist.title}. Export the list, open each match, or
            share a transfer page.
          </p>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => downloadText(`${playlist.title}.csv`, exportCsv(matches, destination), "text/csv")}
              className="rounded-2xl border border-[var(--line)] px-4 py-4 text-left"
            >
              Download CSV
            </button>
            <button
              type="button"
              onClick={() =>
                downloadText(`${playlist.title}.json`, exportJson(playlist.title, matches, destination), "application/json")
              }
              className="rounded-2xl border border-[var(--line)] px-4 py-4 text-left"
            >
              Download JSON
            </button>
            <button
              type="button"
              onClick={() =>
                downloadText(`${playlist.title}.m3u8`, exportM3u(playlist.title, matches), "audio/x-mpegurl")
              }
              className="rounded-2xl border border-[var(--line)] px-4 py-4 text-left"
            >
              Download M3U8
            </button>
            {sharePath ? (
              <a href={sharePath} className="rounded-2xl border border-[var(--line)] px-4 py-4">
                Open shareable transfer page
              </a>
            ) : null}
          </div>

          {queueUrls.length > 0 ? (
            <div className="mt-5 rounded-2xl bg-[var(--bg)] p-4">
              <p className="font-medium">YouTube watch list</p>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Open the queue, then save it as a playlist in YouTube. No sign-in is required here.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {queueUrls.map((queueUrl, index) => (
                  <a
                    key={queueUrl}
                    href={queueUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-full bg-[var(--copper)] px-4 py-2 text-sm text-[#1a120c]"
                  >
                    Open queue {queueUrls.length > 1 ? index + 1 : ""}
                  </a>
                ))}
              </div>
            </div>
          ) : null}

          {oauth.spotify || oauth.youtube ? (
            <div className="mt-5 rounded-2xl border border-[var(--line)] p-4">
              <p className="font-medium">Direct playlist create</p>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Connect Spotify or YouTube to create the destination playlist in one step.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {oauth.spotify ? (
                  <a href="/api/oauth/spotify/start" className="rounded-full border border-[var(--line)] px-4 py-2 text-sm">
                    Connect Spotify
                  </a>
                ) : null}
                {oauth.youtube ? (
                  <a href="/api/oauth/google/start" className="rounded-full border border-[var(--line)] px-4 py-2 text-sm">
                    Connect YouTube
                  </a>
                ) : null}
                {session.connected ? (
                  <button
                    type="button"
                    onClick={() => void createOnDestination()}
                    className="rounded-full bg-[var(--sage)] px-4 py-2 text-sm text-[#102018]"
                  >
                    Create playlist on {session.provider}
                  </button>
                ) : null}
              </div>
              {createdUrl ? (
                <a href={createdUrl} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm text-[var(--copper)]">
                  Open created playlist
                </a>
              ) : null}
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => {
              setStep("import");
              setPlaylist(null);
              setMatches([]);
            }}
            className="mt-6 rounded-2xl border border-[var(--line)] px-5 py-3 text-sm"
          >
            Transfer another playlist
          </button>
        </section>
      ) : null}

      {swapIndex !== null ? (
        <div className="fixed inset-0 z-20 flex items-end justify-center bg-black/60 p-4 sm:items-center">
          <div className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--bg-raise)] p-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-serif text-2xl">Swap match</h3>
              <button
                type="button"
                onClick={() => setSwapIndex(null)}
                className="min-h-11 rounded-2xl border border-[var(--line)] px-4 text-sm"
              >
                Close
              </button>
            </div>
            <div className="mt-3 min-h-0 flex-1 overflow-auto">
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                value={swapQuery}
                onChange={(event) => setSwapQuery(event.target.value)}
                className="min-h-11 w-full min-w-0 flex-1 rounded-2xl border border-[var(--line)] bg-[var(--bg)] px-3 text-sm"
              />
              <button type="button" onClick={() => void searchSwap()} className="min-h-11 rounded-2xl bg-[var(--copper)] px-4 text-sm text-[#1a120c]">
                Search
              </button>
            </div>
            <ul className="mt-4 space-y-2">
              {swapResults.map((candidate) => (
                <li key={`${candidate.url}-${candidate.title}`}>
                  <button
                    type="button"
                    onClick={() => {
                      updateMatch(swapIndex, {
                        best: candidate,
                        confidence: candidate.score >= 0.9 ? "exact" : candidate.score >= 0.78 ? "high" : "medium",
                        score: candidate.score,
                        selected: true,
                      });
                      setSwapIndex(null);
                    }}
                    className="w-full rounded-2xl border border-[var(--line)] px-3 py-3 text-left text-sm"
                  >
                    <span className="font-medium">
                      {candidate.artist} — {candidate.title}
                    </span>
                    <span className="mt-1 block text-xs text-[var(--muted)]">
                      {Math.round(candidate.score * 100)}% · {formatDuration(candidate.durationMs)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function PlaylistHeader({ playlist }: { playlist: Playlist }) {
  return (
    <div className="flex items-center gap-4">
      {playlist.artworkUrl ? (
        // External artwork hosts vary by source, so a plain image avoids a brittle allowlist.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={playlist.artworkUrl} alt="" className="h-16 w-16 rounded-2xl object-cover" />
      ) : (
        <div className="groove h-16 w-16 rounded-2xl bg-[var(--bg-soft)]" />
      )}
      <div>
        <p className="text-xs uppercase tracking-[0.18em] text-[var(--muted)]">{playlist.source}</p>
        <h2 className="font-serif text-2xl">{playlist.title}</h2>
        <p className="text-sm text-[var(--muted)]">
          {playlist.tracks.length} tracks{playlist.owner ? ` · ${playlist.owner}` : ""}
        </p>
      </div>
    </div>
  );
}

function TrackPreview({ tracks }: { tracks: Playlist["tracks"] }) {
  return (
    <ul className="mt-6 divide-y divide-[var(--line)]">
      {tracks.slice(0, 8).map((track) => (
        <li key={track.id} className="flex items-center justify-between gap-3 py-2 text-sm">
          <span className="truncate">
            {track.artist ? `${track.artist} — ` : ""}
            {track.title}
          </span>
          <span className="text-[var(--muted)]">{formatDuration(track.durationMs)}</span>
        </li>
      ))}
      {tracks.length > 8 ? (
        <li className="py-2 text-sm text-[var(--muted)]">+ {tracks.length - 8} more tracks</li>
      ) : null}
    </ul>
  );
}

function ConfidenceBadge({ confidence }: { confidence: MatchConfidence }) {
  const color = {
    exact: "var(--exact)",
    high: "var(--high)",
    medium: "var(--medium)",
    unmatched: "var(--unmatched)",
  }[confidence];
  return (
    <span className="rounded-full px-2 py-0.5 text-[11px] uppercase tracking-[0.14em]" style={{ color, border: `1px solid ${color}` }}>
      {CONFIDENCE_LABEL[confidence]}
    </span>
  );
}

function HistoryList({ history }: { history: TransferRecord[] }) {
  return (
    <div className="rounded-[28px] border border-[var(--line)] bg-[var(--bg-raise)] p-5">
      <h3 className="font-serif text-xl">Recent transfers</h3>
      {history.length === 0 ? (
        <p className="mt-3 text-sm text-[var(--muted)]">Your finished transfers stay in this browser.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {history.map((item) => (
            <li key={item.id} className="text-sm">
              <a href={item.shareId ? `/t/${item.shareId}` : "#"} className="font-medium">
                {item.playlistTitle}
              </a>
              <p className="text-xs text-[var(--muted)]">
                {item.source} → {item.destination} · {item.matchedCount}/{item.trackCount} matched
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
