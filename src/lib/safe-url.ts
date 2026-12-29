import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const ALLOWED_HOSTS = new Set([
  "open.spotify.com",
  "spotify.com",
  "api.spotify.com",
  "accounts.spotify.com",
  "www.youtube.com",
  "youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
  "music.apple.com",
  "itunes.apple.com",
  "amp-api.music.apple.com",
  "api.deezer.com",
  "www.deezer.com",
  "deezer.com",
  "soundcloud.com",
  "www.soundcloud.com",
  "m.soundcloud.com",
  "api-v2.soundcloud.com",
  "api.soundcloud.com",
  "a-v2.sndcdn.com",
  "tidal.com",
  "listen.tidal.com",
  "music.amazon.com",
  "musicbrainz.org",
  "www.googleapis.com",
  "oauth2.googleapis.com",
  "accounts.google.com",
]);

function ipv4ToInt(ip: string): number {
  return ip.split(".").reduce((acc, octet) => (acc << 8) + Number(octet), 0) >>> 0;
}

function isPrivateIp(ip: string): boolean {
  if (ip === "::1" || ip === "0.0.0.0") return true;
  if (ip.startsWith("fe80:") || ip.startsWith("fc") || ip.startsWith("fd")) return true;
  if (ip.includes(":")) {
    return ip === "::1" || ip.startsWith("fc") || ip.startsWith("fd") || ip.startsWith("fe80");
  }
  const value = ipv4ToInt(ip);
  const ranges: Array<[number, number]> = [
    [ipv4ToInt("0.0.0.0"), ipv4ToInt("0.255.255.255")],
    [ipv4ToInt("10.0.0.0"), ipv4ToInt("10.255.255.255")],
    [ipv4ToInt("127.0.0.0"), ipv4ToInt("127.255.255.255")],
    [ipv4ToInt("169.254.0.0"), ipv4ToInt("169.254.255.255")],
    [ipv4ToInt("172.16.0.0"), ipv4ToInt("172.31.255.255")],
    [ipv4ToInt("192.168.0.0"), ipv4ToInt("192.168.255.255")],
  ];
  return ranges.some(([start, end]) => value >= start && value <= end);
}

export function isAllowedHost(hostname: string): boolean {
  return ALLOWED_HOSTS.has(hostname.toLowerCase());
}

export async function assertSafeUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("That link is not a valid URL.");
  }
  if (url.protocol !== "https:") {
    throw new Error("Only https links from supported music services can be imported.");
  }
  if (!isAllowedHost(url.hostname)) {
    throw new Error("That website is not a supported music service.");
  }
  const addresses = isIP(url.hostname)
    ? [{ address: url.hostname }]
    : await lookup(url.hostname, { all: true });
  if (addresses.some((entry) => isPrivateIp(entry.address))) {
    throw new Error("That link resolves to a private address and cannot be imported.");
  }
  return url;
}
