import { describe, expect, it } from "vitest";

import { isBlockedHost, isHttpUrl, isPrivateIp, normalizeHttpUrl } from "@/lib/url-safety";
import { buildVaultSearch, parseTags, selfAndDescendantIds, validateVaultSearch } from "@/lib/vault-tree";

describe("Live Link addresses", () => {
  it("accepts http and https addresses", () => {
    expect(normalizeHttpUrl("https://example.org/a?b=1")).toEqual({ ok: true, url: "https://example.org/a?b=1" });
    expect(normalizeHttpUrl("http://example.org")).toEqual({ ok: true, url: "http://example.org/" });
    expect(normalizeHttpUrl("example.org")).toEqual({ ok: true, url: "https://example.org/" });
  });

  it.each(["javascript:alert(1)", "data:text/html,<b>x</b>", "ftp://example.org", "mailto:a@b.co", "file:///etc/passwd", ""])(
    "rejects %s",
    (input) => {
      expect(normalizeHttpUrl(input).ok).toBe(false);
    },
  );

  it("only renders http and https addresses as links", () => {
    expect(isHttpUrl("https://example.org")).toBe(true);
    expect(isHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isHttpUrl(null)).toBe(false);
  });
});

describe("page reader safety", () => {
  it.each(["localhost", "127.0.0.1", "10.0.0.5", "192.168.1.1", "169.254.169.254", "[::1]", "[::ffff:127.0.0.1]", "printer.local"])(
    "refuses the private or internal host %s",
    (host) => {
      expect(isBlockedHost(host)).toBe(true);
    },
  );

  it("allows public hosts and addresses", () => {
    expect(isBlockedHost("example.org")).toBe(false);
    expect(isPrivateIp("93.184.216.34")).toBe(false);
  });
});

describe("folders", () => {
  const folders = [
    { id: "a", parentId: null, name: "A" },
    { id: "b", parentId: "a", name: "B" },
    { id: "c", parentId: "b", name: "C" },
    { id: "d", parentId: null, name: "D" },
  ];

  it("can't be moved inside itself or its own subfolders", () => {
    expect([...selfAndDescendantIds(folders, "a")].sort()).toEqual(["a", "b", "c"]);
  });

  it("keeps only a well-formed folder id in the address", () => {
    const id = "3f2b8c1e-1111-4222-8333-444455556666";
    expect(validateVaultSearch({ folder: id, view: "list", sort: "newest" })).toEqual(buildVaultSearch(id, "list", "newest"));
    expect(validateVaultSearch({ folder: "nope", sort: "name" })).toEqual({});
  });

  it("cleans up tags", () => {
    expect(parseTags("work, #reading , Work")).toEqual(["work", "reading"]);
  });
});
