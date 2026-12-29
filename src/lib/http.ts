import { FETCH_TIMEOUT_MS, MAX_FETCH_BYTES, MAX_REDIRECTS } from "./limits";
import { assertSafeUrl } from "./safe-url";

const DEFAULT_HEADERS = {
  "user-agent":
    "Mozilla/5.0 (compatible; PlaylistBridge/1.0; +https://github.com/playlist-bridge)",
  accept: "text/html,application/json;q=0.9,*/*;q=0.8",
  "accept-language": "en-US,en;q=0.8",
};

export class ImportError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

async function readLimited(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > MAX_FETCH_BYTES) {
      throw new ImportError("The playlist page was too large to import safely.", 413);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString("utf8");
}

export async function safeFetch(
  rawUrl: string,
  init: RequestInit = {},
): Promise<{ url: string; status: number; body: string; contentType: string }> {
  let current = rawUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const url = await assertSafeUrl(current);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        ...init,
        redirect: "manual",
        signal: controller.signal,
        headers: {
          ...DEFAULT_HEADERS,
          ...(init.headers ?? {}),
        },
      });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("location");
        if (!location) throw new ImportError("The music service redirected without a destination.");
        current = new URL(location, url).toString();
        continue;
      }
      const body = await readLimited(response);
      return {
        url: url.toString(),
        status: response.status,
        body,
        contentType: response.headers.get("content-type") ?? "",
      };
    } catch (error) {
      if (error instanceof ImportError) throw error;
      if (error instanceof Error && error.name === "AbortError") {
        throw new ImportError("The music service took too long to respond.", 504);
      }
      throw new ImportError("Could not reach that music service.", 502);
    } finally {
      clearTimeout(timer);
    }
  }
  throw new ImportError("Too many redirects while opening that playlist.");
}

export async function safeJson<T>(rawUrl: string, init: RequestInit = {}): Promise<T> {
  const response = await safeFetch(rawUrl, {
    ...init,
    headers: {
      accept: "application/json",
      ...(init.headers ?? {}),
    },
  });
  if (response.status === 404) {
    throw new ImportError("That playlist was not found or is private.", 404);
  }
  if (response.status === 401 || response.status === 403) {
    throw new ImportError("That playlist is private or the service blocked the request.", 403);
  }
  if (response.status >= 400) {
    throw new ImportError("The music service could not return that playlist.", 502);
  }
  try {
    return JSON.parse(response.body) as T;
  } catch {
    throw new ImportError("The music service returned data we could not read.", 502);
  }
}

export function extractJsonAssignment(html: string, marker: string): unknown | null {
  const index = html.indexOf(marker);
  if (index < 0) return null;
  const start = html.indexOf("{", index);
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < html.length; i += 1) {
    const char = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}
