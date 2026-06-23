// ---------------------------------------------------------------------------
// Minimal RSS/Atom XML parser — no external dependencies
// ---------------------------------------------------------------------------

export interface FeedEntry {
  title: string;
  link: string;
  description: string;
  published: string;
  guid?: string;
}

export interface FeedData {
  title: string;
  description: string;
  link: string;
  entries: FeedEntry[];
}

// ---------------------------------------------------------------------------
// Simple XML tag iterator
// ---------------------------------------------------------------------------

function* iterTags(xml: string): Generator<{ name: string; attrs: Record<string, string>; inner: string }> {
  const tagRe = /<(\/?)(\w[\w:-]*)([^>]*?)>/gs;
  const attrRe = /(\w[\w:-]*)="([^"]*)"/g;
  const stack: { name: string; attrs: Record<string, string>; start: number }[] = [];
  let lastIndex = 0;

  for (const match of xml.matchAll(tagRe)) {
    const isClosing = match[1] === "/";
    const name = match[2].toLowerCase();
    const attrsRaw = match[3];

    if (isClosing) {
      // Self-closing check handled below
      continue;
    }

    // Check self-closing
    if (attrsRaw.trim().endsWith("/") || xml[match.index! + match[0].length - 1] === "/") {
      // Self-closing tag — yield immediately
      const attrs: Record<string, string> = {};
      const clean = attrsRaw.replace(/\/$/, "").trim();
      for (const a of clean.matchAll(attrRe)) {
        attrs[a[1].toLowerCase()] = a[2];
      }
      yield { name, attrs, inner: "" };
      continue;
    }

    // Find matching closing tag
    const closeTag = `</${name}>`;
    const searchStart = match.index! + match[0].length;
    const closeIdx = xml.toLowerCase().indexOf(closeTag, searchStart);
    if (closeIdx === -1) continue; // malformed, skip

    const inner = xml.slice(searchStart, closeIdx);

    const attrs: Record<string, string> = {};
    for (const a of clean.matchAll(attrRe)) {
      attrs[a[1].toLowerCase()] = a[2];
    }

    yield { name, attrs, inner };
  }
}

// ---------------------------------------------------------------------------
// HTML entity decoder
// ---------------------------------------------------------------------------

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, "/")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/<[^>]*>/g, "") // Strip remaining HTML tags
    .replace(/\s+/g, " ")
    .trim();
}

function getTagContent(xml: string, tagName: string): string | null {
  const re = new RegExp(`<${tagName}[^>]*>(.*?)</${tagName}>`, "is");
  const m = re.exec(xml);
  return m ? decodeEntities(m[1].trim()) : null;
}

function getTagContentOrAlt(xml: string, primaryTag: string, altTag: string): string {
  return getTagContent(xml, primaryTag) ?? getTagContent(xml, altTag) ?? "";
}

// ---------------------------------------------------------------------------
// Parse RSS 2.0
// ---------------------------------------------------------------------------

function parseRSS(xml: string): FeedData {
  const channelMatch = /<channel[^>]*>([\s\S]*?)<\/channel>/i.exec(xml);
  if (!channelMatch) throw new Error("No <channel> found in RSS feed.");

  const channel = channelMatch[1];

  const title = getTagContent(channel, "title") ?? "Untitled Feed";
  const description = getTagContent(channel, "description") ?? "";
  const link = getTagContent(channel, "link") ?? "";

  const entries: FeedEntry[] = [];
  const itemRe = /<item[^>]*>([\s\S]*?)<\/item>/gi;
  let itemMatch: RegExpExecArray | null;

  while ((itemMatch = itemRe.exec(channel)) !== null) {
    const itemXml = itemMatch[1];
    entries.push({
      title: getTagContent(itemXml, "title") ?? "",
      link: getTagContent(itemXml, "link") ?? "",
      description: getTagContent(itemXml, "description") ?? "",
      published: getTagContent(itemXml, "pubDate") ?? getTagContent(itemXml, "dc:date") ?? "",
      guid: getTagContent(itemXml, "guid") ?? undefined,
    });
  }

  return { title, description, link, entries };
}

// ---------------------------------------------------------------------------
// Parse Atom
// ---------------------------------------------------------------------------

function parseAtom(xml: string): FeedData {
  const title = getTagContent(xml, "title") ?? "Untitled Feed";
  const subtitle = getTagContent(xml, "subtitle") ?? "";

  // Atom link is in <link href="..."/>
  const linkMatch = /<link[^>]+href="([^"]*)"/i.exec(xml);
  const link = linkMatch ? decodeEntities(linkMatch[1]) : "";

  const entries: FeedEntry[] = [];
  const entryRe = /<entry[^>]*>([\s\S]*?)<\/entry>/gi;
  let entryMatch: RegExpExecArray | null;

  while ((entryMatch = entryRe.exec(xml)) !== null) {
    const entryXml = entryMatch[1];
    const entryLinkMatch = /<link[^>]+href="([^"]*)"/i.exec(entryXml);

    entries.push({
      title: getTagContent(entryXml, "title") ?? "",
      link: entryLinkMatch ? decodeEntities(entryLinkMatch[1]) : "",
      description: getTagContent(entryXml, "summary") ?? getTagContent(entryXml, "content") ?? "",
      published: getTagContent(entryXml, "published") ?? getTagContent(entryXml, "updated") ?? "",
      guid: getTagContent(entryXml, "id") ?? undefined,
    });
  }

  return { title, description: subtitle, link, entries };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function parseFeed(xml: string): FeedData {
  const isAtom = xml.includes("xmlns") && (xml.includes("http://www.w3.org/2005/Atom") || xml.includes("atom"));
  return isAtom ? parseAtom(xml) : parseRSS(xml);
}
