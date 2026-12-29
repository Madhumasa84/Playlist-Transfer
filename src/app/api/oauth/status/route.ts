import { NextResponse } from "next/server";
import { oauthStatus } from "@/lib/oauth";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json(oauthStatus());
}
