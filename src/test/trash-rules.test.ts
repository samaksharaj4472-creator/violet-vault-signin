import { describe, expect, it } from "vitest";

import { daysUntilPurge, isReachable } from "@/lib/vault-tree";

const DAY = 24 * 60 * 60 * 1000;
const deletedAt = "2026-12-01T00:00:00.000Z";
const at = (days: number) => new Date(deletedAt).getTime() + days * DAY;

describe("trash", () => {
  it("keeps a deleted item for 30 days", () => {
    expect(daysUntilPurge(deletedAt, at(0))).toBe(30);
    expect(daysUntilPurge(deletedAt, at(10))).toBe(20);
    expect(daysUntilPurge(deletedAt, at(29.5))).toBe(1);
  });

  it("has no days left once the 30 days are up", () => {
    expect(daysUntilPurge(deletedAt, at(30))).toBe(0);
    expect(daysUntilPurge(deletedAt, at(45))).toBe(0);
  });

  it("treats a place as gone when any folder above it is in the trash", () => {
    // "b" sits inside "a", and "a" is in the trash, so it is missing from the live folders.
    const live = [
      { id: "b", parentId: "a", name: "B" },
      { id: "c", parentId: null, name: "C" },
    ];
    expect(isReachable(live, null)).toBe(true);
    expect(isReachable(live, "c")).toBe(true);
    expect(isReachable(live, "b")).toBe(false);
    expect(isReachable(live, "a")).toBe(false);
  });
});
