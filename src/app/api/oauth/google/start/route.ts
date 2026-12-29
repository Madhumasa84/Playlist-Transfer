import { NextResponse } from "next/server";
import { oauthStatus, publicBaseUrl, randomState, sealSession, sessionCookie } from "@/lib/oauth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!oauthStatus().youtube) {
    return NextResponse.json({ error: "Google credentials are not configured." }, { status: 400 });
  }
  const state = randomState();
  const redirectUri = `${publicBaseUrl(request)}/api/oauth/google/callback`;
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID!.trim());
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "https://www.googleapis.com/auth/youtube");
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("state", state);
  const cookie = await sealSession({ provider: "youtube", state });
  const response = NextResponse.redirect(url);
  response.headers.set("set-cookie", sessionCookie(cookie, 600));
  return response;
}
