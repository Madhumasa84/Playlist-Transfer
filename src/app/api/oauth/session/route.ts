import { NextResponse } from "next/server";
import { openSession, readCookie } from "@/lib/oauth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const session = await openSession<{ provider: string; accessToken?: string }>(readCookie(request));
  return NextResponse.json({
    connected: Boolean(session?.accessToken),
    provider: session?.accessToken ? session.provider : null,
  });
}
