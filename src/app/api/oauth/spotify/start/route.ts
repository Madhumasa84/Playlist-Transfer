import { NextResponse } from "next/server";
import { oauthStatus, publicBaseUrl, randomState, sealSession, sessionCookie } from "@/lib/oauth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!oauthStatus().spotify) {
    return NextResponse.json({ error: "Spotify credentials are not configured." }, { status: 400 });
  }
  const state = randomState();
  const redirectUri = `${publicBaseUrl(request)}/api/oauth/spotify/callback`;
  const url = new URL("https://accounts.spotify.com/authorize");
  url.searchParams.set("client_id", process.env.SPOTIFY_CLIENT_ID!.trim());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("scope", "playlist-modify-public playlist-modify-private");
  url.searchParams.set("state", state);
  const cookie = await sealSession({ provider: "spotify", state });
  const response = NextResponse.redirect(url);
  response.headers.set("set-cookie", sessionCookie(cookie, 600));
  return response;
}
