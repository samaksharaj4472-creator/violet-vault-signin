import { extractMetadata, type LinkPreview } from "@/lib/link-metadata";
import { isBlockedHost, isIpLiteral, isPrivateIp } from "@/lib/url-safety";

// The only place the server fetches an address a user typed. Every hop, redirects included, is
// checked so the fetcher can never be pointed at private or internal machines.

const MAX_REDIRECTS = 5;
const MAX_HTML_BYTES = 300_000;
const TIMEOUT_MS = 8_000;
const USER_AGENT = "Mozilla/5.0 (compatible; VioletVaultBot/1.0; +link preview)";

export class UnsafeUrlError extends Error {}

async function resolveAddresses(hostname: string, type: "A" | "AAAA", signal: AbortSignal): Promise<string[]> {
  const response = await fetch(
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(hostname)}&type=${type}`,
    { headers: { accept: "application/dns-json" }, signal },
  );
  if (!response.ok) throw new UnsafeUrlError("Address lookup failed");
  const body = (await response.json()) as { Answer?: { type: number; data: string }[] };
  const wanted = type === "A" ? 1 : 28;
  return (body.Answer ?? []).filter((answer) => answer.type === wanted).map((answer) => answer.data);
}

async function assertPublicUrl(url: URL, signal: AbortSignal): Promise<void> {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new UnsafeUrlError("Only http and https");
  if (url.username || url.password) throw new UnsafeUrlError("Credentials are not allowed");
  if (url.port && url.port !== "80" && url.port !== "443") throw new UnsafeUrlError("Unusual port");
  if (isBlockedHost(url.hostname)) throw new UnsafeUrlError("Private or internal address");
  if (isIpLiteral(url.hostname)) return;
  // Fails closed: when the lookup can't confirm every address is public, nothing is fetched.
  const [v4, v6] = await Promise.all([
    resolveAddresses(url.hostname, "A", signal),
    resolveAddresses(url.hostname, "AAAA", signal),
  ]);
  const all = [...v4, ...v6];
  if (all.length === 0) throw new UnsafeUrlError("Address not found");
  if (all.some((address) => isPrivateIp(address))) throw new UnsafeUrlError("Private or internal address");
}

async function safeFetch(rawUrl: string, accept: string, signal: AbortSignal): Promise<{ response: Response; url: string }> {
  let current = new URL(rawUrl);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    await assertPublicUrl(current, signal);
    const response = await fetch(current.href, {
      method: "GET",
      redirect: "manual",
      headers: { "user-agent": USER_AGENT, accept, "accept-language": "en" },
      signal,
    });
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel().catch(() => undefined);
      current = new URL(location, current);
      continue;
    }
    return { response, url: current.href };
  }
  throw new UnsafeUrlError("Too many redirects");
}

async function readLimitedText(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let text = "";
  let received = 0;
  while (received < MAX_HTML_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    text += decoder.decode(value, { stream: true });
    if (/<\/head\s*>/i.test(text)) break;
  }
  await reader.cancel().catch(() => undefined);
  return text;
}

export async function fetchPreview(url: string): Promise<LinkPreview> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const { response, url: finalUrl } = await safeFetch(url, "text/html,application/xhtml+xml", signal);
  const type = response.headers.get("content-type") ?? "";
  if (!response.ok || !/html/i.test(type)) {
    await response.body?.cancel().catch(() => undefined);
    return { title: null, description: null, imageUrl: null, faviconUrl: new URL("/favicon.ico", finalUrl).href };
  }
  return extractMetadata(await readLimitedText(response), finalUrl);
}

/** A link "works" when the site answers; missing pages and server errors count as broken. */
export async function checkReachable(url: string): Promise<boolean> {
  try {
    const { response } = await safeFetch(url, "*/*", AbortSignal.timeout(TIMEOUT_MS));
    await response.body?.cancel().catch(() => undefined);
    return response.status < 400 || [401, 403, 405, 429].includes(response.status);
  } catch {
    return false;
  }
}
