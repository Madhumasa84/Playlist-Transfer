import type { TransferRecord } from "./types";

const KEY = "playlist-bridge-history";

export function loadHistory(): TransferRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as TransferRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHistory(record: TransferRecord): TransferRecord[] {
  const next = [record, ...loadHistory().filter((item) => item.id !== record.id)].slice(0, 20);
  window.localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}
