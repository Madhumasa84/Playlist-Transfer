# Playlist Bridge

Playlist Bridge is an open-source web app for moving a music playlist from one service to another. Paste a public playlist link, review the matches, then export or open the tracks on the destination platform.

The core flow works with no API keys: import, match, review, and export.

Live app: [playlist-bridge.apps.grok.bot](https://playlist-bridge.apps.grok.bot)

**Author:** Madhusudhanan G  
**License:** MIT

## Demo

Desktop walkthrough of the sample playlist: import, match, review, and transfer.

<video src="docs/demo/demo.mp4" controls width="720"></video>

[Watch the desktop demo](docs/demo/demo.mp4) · [Mobile demo](docs/demo/demo-mobile.mp4) · [Transfer screen](docs/demo/demo-transfer.mp4)

![Desktop home](docs/demo/screenshots/desktop-home.png)
![Match review](docs/demo/screenshots/desktop-review.png)
![Transfer options](docs/demo/screenshots/desktop-transfer.png)
![Mobile home](docs/demo/screenshots/mobile-home.png)

## Supported platforms

| Platform | Import public playlists | Match / open tracks | Direct playlist create |
| --- | --- | --- | --- |
| Spotify | Yes, via the public embed. Longer lists need optional Spotify credentials. | Search links, or Spotify search when credentials are set | Optional OAuth |
| YouTube / YouTube Music | Yes | Yes, public search | Optional OAuth. Without OAuth, a watch-list link can open the whole set |
| Apple Music | Yes, public playlist pages | Yes, iTunes Search | Export and per-track links |
| Deezer | Yes, public API | Yes, public API | Export and per-track links |
| SoundCloud | Yes, public playlist resolve | Yes, public search | Export and per-track links |
| Tidal | Best-effort public page read; otherwise use a file or pasted list | Search links after catalog matching | Export and per-track links |
| Amazon Music | Best-effort public page read; otherwise use a file or pasted list | Search links after catalog matching | Export and per-track links |

You can also import CSV, JSON, M3U/M3U8, or a plain `Artist - Track` list, and try a built-in sample playlist.

## Quick start

```bash
npm install
npm test
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

```bash
npm run build
npm start
```

## Optional OAuth and environment

Copy `.env.example` if you want longer Spotify imports or one-click playlist creation.

| Variable | Purpose |
| --- | --- |
| `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` | Spotify client-credentials search and import, plus OAuth playlist create |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | YouTube OAuth playlist create |
| `YOUTUBE_API_KEY` | Official YouTube search instead of the public search endpoint |
| `APP_PUBLIC_URL` | Public origin used to build OAuth redirect URIs |

Redirect URIs:

- `{APP_PUBLIC_URL}/api/oauth/spotify/callback`
- `{APP_PUBLIC_URL}/api/oauth/google/callback`

Without these values, users can still import, match, export CSV/JSON/M3U8, open per-track destination links, and use a YouTube watch-list URL.

## How it works

1. **Import.** The server reads a public playlist URL or a local file. Outbound fetches are limited to known music hosts.
2. **Match.** Each track is searched on the destination when a public endpoint exists. Otherwise the app matches against Deezer and iTunes metadata and builds a destination search link.
3. **Score.** Titles, artists, and durations are normalized, then labeled exact, high, medium, or unmatched.
4. **Review.** You can deselect tracks, search alternatives, and swap a match.
5. **Transfer.** Export files, open a shareable summary page, or create a playlist when OAuth is configured.

Transfer history is stored in the browser. Share pages are stored in the app database.

## Architecture

- `src/app` — Next.js pages and API routes
- `src/lib/parsers` — CSV, JSON, M3U, and text importers
- `src/lib/importers` — public playlist readers for each service
- `src/lib/match` — search adapters and scoring
- `src/lib/export.ts` — CSV, JSON, and M3U8 writers
- `migrations` — share-page tables

## Limits

- Private or region-locked playlists cannot be imported from a link.
- Spotify public embeds may return only the first 100 tracks unless API credentials are configured.
- Matching depends on public catalog search and can miss remixes, karaoke versions, or unofficial uploads.
- Tidal and Amazon Music often hide public track lists, so a file or pasted list is the reliable fallback.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT © 2026 Madhusudhanan G. See [LICENSE](LICENSE).
