import { describe, expect, it } from "vitest";

import { resolveTheme } from "@/lib/theme";

describe("theme choice", () => {
  it("follows the system theme by default", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });

  it("keeps the user's own choice over the system theme", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });
});
