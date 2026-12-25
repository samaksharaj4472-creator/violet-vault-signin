import { describe, expect, it } from "vitest";

import { checkUpload } from "@/lib/upload-rules";

const MB = 1024 * 1024;

describe("upload rules", () => {
  it("allows a file of exactly 25 MB and rejects anything larger", () => {
    expect(checkUpload({ name: "video.mp4", size: 25 * MB })).toEqual({ ok: true });
    const tooBig = checkUpload({ name: "video.mp4", size: 25 * MB + 1 });
    expect(tooBig.ok).toBe(false);
    expect(tooBig.ok ? "" : tooBig.message).toContain("25 MB");
  });

  it.each(["exe", "bat", "cmd", "sh", "msi", "apk", "js"])("blocks .%s files", (ext) => {
    const result = checkUpload({ name: `tool.${ext}`, size: 10 });
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.message).toContain(`.${ext}`);
  });

  it("blocks executables whatever the letter case or trailing dots", () => {
    expect(checkUpload({ name: "SETUP.EXE", size: 10 }).ok).toBe(false);
    expect(checkUpload({ name: "run.sh. ", size: 10 }).ok).toBe(false);
  });

  it("allows ordinary files", () => {
    expect(checkUpload({ name: "notes.pdf", size: 10 }).ok).toBe(true);
    expect(checkUpload({ name: "data.json", size: 10 }).ok).toBe(true);
    expect(checkUpload({ name: "README", size: 10 }).ok).toBe(true);
  });
});
