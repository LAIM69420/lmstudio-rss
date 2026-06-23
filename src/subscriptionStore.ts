import * as fs from "node:fs/promises";
import * as path from "node:path";

export interface Subscription {
  url: string;
  title: string;
  addedAt: string;
  lastFetched: string | null;
}

interface StoreData {
  version: 1;
  subscriptions: Subscription[];
}

let storePath = "./.lmstudio-rss-subscriptions.json";

export function setStorePath(p: string): void {
  storePath = path.resolve(p);
}

async function load(): Promise<Subscription[]> {
  try {
    const raw = await fs.readFile(storePath, "utf-8");
    const parsed = JSON.parse(raw) as StoreData;
    if (parsed.version === 1 && Array.isArray(parsed.subscriptions)) {
      return parsed.subscriptions;
    }
  } catch { /* init */ }
  return [];
}

async function save(subs: Subscription[]): Promise<void> {
  const data: StoreData = { version: 1, subscriptions: subs };
  await fs.mkdir(path.dirname(storePath), { recursive: true });
  await fs.writeFile(storePath, JSON.stringify(data, null, 2), "utf-8");
}

export async function subscribe(url: string, title: string): Promise<string | null> {
  const subs = await load();
  if (subs.some((s) => s.url === url)) return "Already subscribed to this feed.";
  subs.push({
    url,
    title,
    addedAt: new Date().toISOString(),
    lastFetched: null,
  });
  await save(subs);
  return null;
}

export async function unsubscribe(url: string): Promise<boolean> {
  const subs = await load();
  const idx = subs.findIndex((s) => s.url === url);
  if (idx === -1) return false;
  subs.splice(idx, 1);
  await save(subs);
  return true;
}

export async function listSubscriptions(): Promise<Subscription[]> {
  return await load();
}

export async function updateLastFetched(url: string): Promise<void> {
  const subs = await load();
  const sub = subs.find((s) => s.url === url);
  if (sub) {
    sub.lastFetched = new Date().toISOString();
    await save(subs);
  }
}
