import { NextResponse } from "next/server";
import { loadShare } from "@/lib/share";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const payload = await loadShare(id);
  if (!payload) return NextResponse.json({ error: "That transfer page was not found." }, { status: 404 });
  return NextResponse.json(payload);
}
