import { NextResponse } from "next/server";
import { searchAlternatives } from "@/lib/match/engine";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { isPlatformId, type Track } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!rateLimit(`search:${clientKey(request)}`, 40, 60_000)) {
    return NextResponse.json({ error: "Too many searches. Wait a moment and try again." }, { status: 429 });
  }
  try {
    const body = (await request.json()) as { query?: string; destination?: string; source?: Track };
    if (!body.query?.trim() || !body.destination || !isPlatformId(body.destination) || !body.source) {
      return NextResponse.json({ error: "Search needs a query, destination, and source track." }, { status: 400 });
    }
    const alternatives = await searchAlternatives(body.query.trim(), body.destination, body.source);
    return NextResponse.json({ alternatives });
  } catch {
    return NextResponse.json({ error: "Search failed. Try again." }, { status: 502 });
  }
}
