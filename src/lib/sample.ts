import type { Playlist } from "./types";

export const SAMPLE_PLAYLIST: Playlist = {
  title: "Night Drive Sample",
  description: "A short built-in playlist so you can try matching and export without a link.",
  source: "sample",
  owner: "Playlist Bridge",
  tracks: [
    { id: "sample-1", title: "One More Time", artist: "Daft Punk", album: "Discovery", durationMs: 320000 },
    { id: "sample-2", title: "Blinding Lights", artist: "The Weeknd", album: "After Hours", durationMs: 200000 },
    { id: "sample-3", title: "Bohemian Rhapsody", artist: "Queen", album: "A Night at the Opera", durationMs: 354000 },
    { id: "sample-4", title: "bad guy", artist: "Billie Eilish", album: "WHEN WE ALL FALL ASLEEP, WHERE DO WE GO?", durationMs: 194000 },
    { id: "sample-5", title: "Smells Like Teen Spirit", artist: "Nirvana", album: "Nevermind", durationMs: 301000 },
    { id: "sample-6", title: "Redbone", artist: "Childish Gambino", album: "Awaken, My Love!", durationMs: 327000 },
    { id: "sample-7", title: "Take On Me", artist: "a-ha", album: "Hunting High and Low", durationMs: 225000 },
    { id: "sample-8", title: "Dreams", artist: "Fleetwood Mac", album: "Rumours", durationMs: 257000 },
  ],
};
