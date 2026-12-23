import { isHttpUrl } from "@/lib/url-safety";

export interface LinkPreview {
  title: string | null;
  description: string | null;
  faviconUrl: string | null;
  imageUrl: string | null;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code.startsWith("#")) {
      const point = code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole;
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

function clean(text: string | undefined, max: number): string | null {
  if (!text) return null;
  const value = decodeEntities(text).replace(/\s+/g, " ").trim();
  return value ? value.slice(0, max) : null;
}

function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  const pattern = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  for (const match of tag.matchAll(pattern)) {
    const name = match[1]?.toLowerCase();
    if (name && !(name in out)) out[name] = match[2] ?? match[3] ?? match[4] ?? "";
  }
  return out;
}

function absolute(href: string | undefined, base: string): string | null {
  if (!href) return null;
  try {
    const url = new URL(decodeEntities(href.trim()), base).href;
    return isHttpUrl(url) && url.length <= 2048 ? url : null;
  } catch {
    return null;
  }
}

/** Reads the title, description, icon and preview image out of a page's HTML. */
export function extractMetadata(html: string, pageUrl: string): LinkPreview {
  const meta: Record<string, string> = {};
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = attributes(match[0]);
    const key = (attrs["property"] ?? attrs["name"] ?? "").toLowerCase();
    const content = attrs["content"];
    if (key && content && !(key in meta)) meta[key] = content;
  }

  let icon: string | undefined;
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const attrs = attributes(match[0]);
    const rel = (attrs["rel"] ?? "").toLowerCase().split(/\s+/);
    if (attrs["href"] && rel.includes("icon")) {
      icon = attrs["href"];
      break;
    }
    if (attrs["href"] && rel.includes("apple-touch-icon") && !icon) icon = attrs["href"];
  }

  const titleTag = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  return {
    title: clean(meta["og:title"] ?? meta["twitter:title"] ?? titleTag, 200),
    description: clean(meta["og:description"] ?? meta["description"] ?? meta["twitter:description"], 500),
    faviconUrl: absolute(icon, pageUrl) ?? absolute("/favicon.ico", pageUrl),
    imageUrl: absolute(meta["og:image"] ?? meta["og:image:url"] ?? meta["twitter:image"], pageUrl),
  };
}
