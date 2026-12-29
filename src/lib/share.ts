import { randomBytes } from "node:crypto";
import { sql } from "./db";
import { MAX_SHARE_TRACKS } from "./limits";
import type { SharePayload } from "./types";

export async function saveShare(payload: SharePayload): Promise<string> {
  const id = randomBytes(9).toString("base64url");
  const trimmed: SharePayload = {
    ...payload,
    tracks: payload.tracks.slice(0, MAX_SHARE_TRACKS),
  };
  await sql("insert into transfers (id, payload) values ($1, $2::jsonb)", [id, JSON.stringify(trimmed)]);
  return id;
}

export async function loadShare(id: string): Promise<SharePayload | null> {
  if (!/^[a-zA-Z0-9_-]{8,24}$/.test(id)) return null;
  const rows = await sql<{ payload: SharePayload | string }>(
    "select payload from transfers where id = $1",
    [id],
  );
  const payload = rows[0]?.payload;
  if (!payload) return null;
  return typeof payload === "string" ? (JSON.parse(payload) as SharePayload) : payload;
}
