import { NextResponse } from "next/server";
import { safeFetch } from "@/lib/http";
import { openSession, publicBaseUrl, readCookie, sealSession, sessionCookie } from "@/lib/oauth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const pending = await openSession<{ provider: string; state: string }>(readCookie(request));
  const home = `${publicBaseUrl(request)}/?oauth=spotify`;
  if (!code || !state || !pending || pending.state !== state) {
    return NextResponse.redirect(`${publicBaseUrl(request)}/?oauth=error`);
  }

  const redirectUri = `${publicBaseUrl(request)}/api/oauth/spotify/callback`;
  const tokenResponse = await safeFetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(
        `${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`,
      ).toString("base64")}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
    }),
  });
  if (tokenResponse.status >= 400) {
    return NextResponse.redirect(`${publicBaseUrl(request)}/?oauth=error`);
  }
  const tokens = JSON.parse(tokenResponse.body) as { access_token?: string; refresh_token?: string };
  if (!tokens.access_token) {
    return NextResponse.redirect(`${publicBaseUrl(request)}/?oauth=error`);
  }
  const cookie = await sealSession({
    provider: "spotify",
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
  });
  const response = NextResponse.redirect(home);
  response.headers.set("set-cookie", sessionCookie(cookie));
  return response;
}
