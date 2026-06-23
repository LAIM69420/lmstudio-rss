import { tool, type ToolsProvider } from "@lmstudio/sdk";
import { z } from "zod";

import { buildConfigSchematics } from "./configSchematics.js";
import { setStorePath, subscribe, unsubscribe, listSubscriptions, updateLastFetched, type Subscription } from "./subscriptionStore.js";
import { parseFeed, type FeedEntry } from "./feedParser.js";

const configSchematics = buildConfigSchematics();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function truncate(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return text.slice(0, maxLen - 3) + "...";
}

function formatEntry(e: FeedEntry, index: number): string {
  const date = e.published ? new Date(e.published).toLocaleDateString() : "?";
  return `${index}. [${date}] ${truncate(e.title, 80)}\n   ${truncate(e.link, 100)}`;
}

async function fetchFeed(url: string, timeoutMs: number): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "lmstudio-rss/1.0" },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Tools provider
// ---------------------------------------------------------------------------

export const toolsProvider: ToolsProvider = async (ctl) => {
  const config = ctl.getPluginConfig(configSchematics);
  const subFile: string = config.get("subscriptionsFile");
  const maxEntries: number = config.get("maxEntries");
  const timeoutMs: number = config.get("timeoutMs");

  setStorePath(subFile);

  // ── Subscribe ────────────────────────────────────────────────────────────
  const subscribeTool = tool({
    name: "rss_subscribe",
    description: "Subscribe to an RSS or Atom feed URL.",
    parameters: {
      url: z.string().url().describe("Feed URL to subscribe to"),
    },
    async implementation({ url }) {
      try {
        // Fetch feed to verify it works and get title
        const xml = await fetchFeed(url, timeoutMs);
        const feed = parseFeed(xml);

        const err = await subscribe(url, feed.title);
        if (err) return err;

        await updateLastFetched(url);
        return `Subscribed to "${feed.title}" (${feed.entries.length} entries fetched).`;
      } catch (err: unknown) {
        return `Failed to subscribe: ${err instanceof Error ? err.message : String(err)}. Make sure the URL is a valid RSS/Atom feed.`;
      }
    },
  });

  // ── Unsubscribe ──────────────────────────────────────────────────────────
  const unsubscribeTool = tool({
    name: "rss_unsubscribe",
    description: "Unsubscribe from an RSS or Atom feed.",
    parameters: {
      url: z.string().url().describe("Feed URL to unsubscribe from"),
    },
    async implementation({ url }) {
      const ok = await unsubscribe(url);
      return ok ? `Unsubscribed from "${url}".` : `Not subscribed to "${url}".`;
    },
  });

  // ── List subscriptions ───────────────────────────────────────────────────
  const listTool = tool({
    name: "rss_list",
    description: "List all subscribed feeds.",
    parameters: {},
    async implementation() {
      const subs = await listSubscriptions();
      if (subs.length === 0) {
        return "No subscriptions yet. Use 'rss_subscribe' to add a feed.";
      }
      const lines = subs.map((s, i) => {
        const fetched = s.lastFetched ? `last fetched ${new Date(s.lastFetched).toLocaleDateString()}` : "never fetched";
        return `${i + 1}. ${s.title}\n   ${s.url}\n   (${fetched})`;
      });
      return `Subscriptions (${subs.length}):\n\n${lines.join("\n\n")}`;
    },
  });

  // ── Fetch ────────────────────────────────────────────────────────────────
  const fetchTool = tool({
    name: "rss_fetch",
    description: "Fetch the latest entries from a subscribed or single-use feed URL.",
    parameters: {
      url: z.string().url().optional().describe("Feed URL to fetch (if omitted, fetches all subscribed feeds)"),
      limit: z.number().int().min(1).max(50).optional().describe("Max entries per feed (default: configured value)"),
    },
    async implementation({ url, limit }) {
      const entryLimit = limit ?? maxEntries;

      // Fetch a specific URL
      if (url) {
        try {
          const xml = await fetchFeed(url, timeoutMs);
          const feed = parseFeed(xml);

          // Update lastFetched if subscribed
          await updateLastFetched(url);

          const entries = feed.entries.slice(0, entryLimit);
          if (entries.length === 0) return `Feed "${feed.title}" has no entries.`;
          return [
            `📡 ${feed.title}`,
            `   ${feed.description}`,
            `   ${feed.link}`,
            `   Showing ${entries.length}/${feed.entries.length} entries:\n`,
            ...entries.map((e, i) => formatEntry(e, i + 1)),
          ].join("\n");
        } catch (err: unknown) {
          return `Failed to fetch feed: ${err instanceof Error ? err.message : String(err)}`;
        }
      }

      // Fetch all subscriptions
      const subs = await listSubscriptions();
      if (subs.length === 0) {
        return "No subscriptions. Use 'rss_subscribe' to add feeds, or pass a URL to 'rss_fetch'.";
      }

      const results: string[] = [];
      for (const sub of subs) {
        try {
          const xml = await fetchFeed(sub.url, timeoutMs);
          const feed = parseFeed(xml);
          await updateLastFetched(sub.url);
          const entries = feed.entries.slice(0, entryLimit);
          results.push(`📡 ${feed.title} (${entries.length}/${feed.entries.length})`);
          // Just show titles for multi-feed fetch
          entries.forEach((e, i) => {
            results.push(`   ${i + 1}. ${truncate(e.title, 100)}`);
          });
          results.push("");
        } catch (err: unknown) {
          results.push(`❌ ${sub.title} — ${err instanceof Error ? err.message : "fetch failed"}\n`);
        }
      }

      return results.join("\n").trim() || "No results.";
    },
  });

  // ── Search ───────────────────────────────────────────────────────────────
  const searchTool = tool({
    name: "rss_search",
    description: "Search within subscribed feeds for entries matching a keyword.",
    parameters: {
      query: z.string().min(1).max(200).describe("Keyword or phrase to search for in entry titles and descriptions"),
      url: z.string().url().optional().describe("Limit search to a specific feed URL"),
    },
    async implementation({ query, url }) {
      const lower = query.toLowerCase();
      const subs = url
        ? (await listSubscriptions()).filter((s) => s.url === url)
        : await listSubscriptions();

      if (subs.length === 0) {
        return url
          ? `Not subscribed to "${url}".`
          : "No subscriptions to search. Add some with 'rss_subscribe'.";
      }

      const matches: { sub: Subscription; entry: FeedEntry }[] = [];

      for (const sub of subs) {
        try {
          const xml = await fetchFeed(sub.url, timeoutMs);
          const feed = parseFeed(xml);
          for (const entry of feed.entries) {
            if (
              entry.title.toLowerCase().includes(lower) ||
              entry.description.toLowerCase().includes(lower)
            ) {
              matches.push({ sub, entry });
            }
          }
        } catch { /* skip failed feeds */ }
      }

      if (matches.length === 0) return `No matches for "${query}".`;

      const lines = matches.map((m, i) => {
        return `${i + 1}. [${m.sub.title}] ${truncate(m.entry.title, 80)}\n   ${truncate(m.entry.link, 80)}`;
      });

      return `${matches.length} match(es) for "${query}":\n\n${lines.join("\n\n")}`;
    },
  });

  return [subscribeTool, unsubscribeTool, listTool, fetchTool, searchTool];
};
