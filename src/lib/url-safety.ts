// Rules for the web addresses a Live Link may hold, shared by the form, the page and the server.

export type UrlResult = { ok: true; url: string } | { ok: false; reason: string };

const MAX_URL_LENGTH = 2048;

/** Accepts only http and https addresses. "example.com" becomes "https://example.com". */
export function normalizeHttpUrl(input: string): UrlResult {
  const raw = input.trim();
  if (!raw) return { ok: false, reason: "Enter a web address." };
  if (raw.length > MAX_URL_LENGTH) return { ok: false, reason: "That address is too long." };
  if (/[\s<>"]/.test(raw)) return { ok: false, reason: "A web address can't contain spaces." };

  let candidate = raw;
  if (!/^https?:\/\//i.test(raw)) {
    // Anything that names another scheme (javascript:, data:, ftp://, mailto:) is refused.
    const beforePath = raw.split(/[/?#]/)[0] ?? "";
    const colon = beforePath.indexOf(":");
    if (colon !== -1 && !/^\d{1,5}$/.test(beforePath.slice(colon + 1))) {
      return { ok: false, reason: "Only http and https addresses can be saved." };
    }
    candidate = `https://${raw}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, reason: "That doesn't look like a web address." };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, reason: "Only http and https addresses can be saved." };
  }
  if (!parsed.hostname) return { ok: false, reason: "That doesn't look like a web address." };
  if (parsed.username || parsed.password) {
    return { ok: false, reason: "Addresses with a username or password can't be saved." };
  }
  if (parsed.href.length > MAX_URL_LENGTH) return { ok: false, reason: "That address is too long." };
  return { ok: true, url: parsed.href };
}

/** True only for a well-formed http or https address; checked again before a link is rendered. */
export function isHttpUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function parseIpv4(host: string): [number, number, number, number] | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return null;
  const parts = [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4])] as const;
  if (parts.some((part) => part > 255)) return null;
  return [parts[0], parts[1], parts[2], parts[3]];
}

function isPrivateIpv4([a, b, c]: [number, number, number, number]): boolean {
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // carrier-grade NAT
  if (a === 169 && b === 254) return true; // link-local, cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  return a >= 224; // multicast and reserved
}

function parseIpv6(host: string): number[] | null {
  let text = host;
  // A trailing dotted IPv4 part ("::ffff:127.0.0.1") becomes two hex groups.
  const lastColon = text.lastIndexOf(":");
  const tail = text.slice(lastColon + 1);
  if (tail.includes(".")) {
    const v4 = parseIpv4(tail);
    if (!v4) return null;
    text = `${text.slice(0, lastColon + 1)}${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const toGroups = (part: string) => (part === "" ? [] : part.split(":"));
  const head = toGroups(halves[0] ?? "");
  const rest = halves.length === 2 ? toGroups(halves[1] ?? "") : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill("0"), ...rest];
  const numbers = groups.map((group) => (/^[0-9a-f]{1,4}$/i.test(group) ? parseInt(group, 16) : NaN));
  return numbers.some((value) => Number.isNaN(value)) ? null : numbers;
}

function isPrivateIpv6(groups: number[]): boolean {
  const g = (index: number) => groups[index] ?? 0;
  const embedded = (): [number, number, number, number] => [g(6) >> 8, g(6) & 255, g(7) >> 8, g(7) & 255];
  const leadingZero = [0, 1, 2, 3, 4].every((index) => g(index) === 0);
  if (leadingZero && g(5) === 0) return g(6) === 0 && g(7) <= 1 ? true : isPrivateIpv4(embedded()); // ::, ::1, ::a.b.c.d
  if (leadingZero && g(5) === 0xffff) return isPrivateIpv4(embedded()); // IPv4-mapped
  if (g(0) === 0x64 && g(1) === 0xff9b) return isPrivateIpv4(embedded()); // NAT64
  if (g(0) === 0x2002) return isPrivateIpv4([g(1) >> 8, g(1) & 255, g(2) >> 8, g(2) & 255]); // 6to4
  if ((g(0) & 0xfe00) === 0xfc00) return true; // unique local
  if ((g(0) & 0xffc0) === 0xfe80) return true; // link-local
  if ((g(0) & 0xff00) === 0xff00) return true; // multicast
  return g(0) === 0x2001 && g(1) === 0x0db8; // documentation
}

/** True for an IP address literal inside a private, loopback, link-local or reserved range. */
export function isPrivateIp(address: string): boolean {
  const host = address.replace(/^\[|\]$/g, "").split("%")[0] ?? "";
  if (host.includes(":")) {
    const groups = parseIpv6(host);
    return groups ? isPrivateIpv6(groups) : true;
  }
  const v4 = parseIpv4(host);
  return v4 ? isPrivateIpv4(v4) : true;
}

export function isIpLiteral(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, "");
  return host.includes(":") || parseIpv4(host) !== null;
}

/** True when a hostname must never be fetched by the server: internal names and private addresses. */
export function isBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (!host) return true;
  if (isIpLiteral(host)) return isPrivateIp(host);
  if (!host.includes(".")) return true; // "localhost", "intranet", bare machine names
  return /(^|\.)(localhost|local|internal|intranet|lan|home|corp|test|invalid|example|onion)$/.test(host);
}
