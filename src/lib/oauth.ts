import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { sql } from "./db";

const COOKIE = "pb_oauth";

export interface OauthStatus {
  spotify: boolean;
  youtube: boolean;
}

export function oauthStatus(): OauthStatus {
  return {
    spotify: Boolean(process.env.SPOTIFY_CLIENT_ID?.trim() && process.env.SPOTIFY_CLIENT_SECRET?.trim()),
    youtube: Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()),
  };
}

export function publicBaseUrl(request: Request): string {
  const configured = process.env.APP_PUBLIC_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  const url = new URL(request.url);
  return url.origin;
}

async function encryptionKey(): Promise<Buffer> {
  const existing = await sql<{ value: string }>("select value from app_secrets where name = $1", [
    "oauth_cookie_key",
  ]);
  if (existing[0]?.value) return Buffer.from(existing[0].value, "hex");
  const value = randomBytes(32).toString("hex");
  await sql(
    "insert into app_secrets (name, value) values ($1, $2) on conflict (name) do nothing",
    ["oauth_cookie_key", value],
  );
  const stored = await sql<{ value: string }>("select value from app_secrets where name = $1", [
    "oauth_cookie_key",
  ]);
  return Buffer.from(stored[0]?.value ?? value, "hex");
}

export async function sealSession(payload: unknown): Promise<string> {
  const key = await encryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encoded = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encoded]).toString("base64url");
}

export async function openSession<T>(token: string | undefined): Promise<T | null> {
  if (!token) return null;
  try {
    const key = await encryptionKey();
    const raw = Buffer.from(token, "base64url");
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const encoded = raw.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const json = Buffer.concat([decipher.update(encoded), decipher.final()]).toString("utf8");
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

export function readCookie(request: Request, name = COOKIE): string | undefined {
  const header = request.headers.get("cookie") ?? "";
  const parts = header.split(";").map((part) => part.trim());
  const match = parts.find((part) => part.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : undefined;
}

export function sessionCookie(value: string, maxAge = 60 * 60 * 8): string {
  return `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

export function randomState(): string {
  return createHash("sha256").update(randomBytes(24)).digest("hex");
}

export { COOKIE as OAUTH_COOKIE };
