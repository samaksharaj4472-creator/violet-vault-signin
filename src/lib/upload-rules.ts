// Upload rules shared by every upload path. Storage enforces the same limits
// (bucket size limit and the vault-files insert policy), so these only give a clear message early.
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const BLOCKED_EXTENSIONS = ["exe", "bat", "cmd", "sh", "msi", "apk", "js"] as const;
export const VAULT_BUCKET = "vault-files";

export type UploadCheck = { ok: true } | { ok: false; message: string };

function extensionOf(name: string): string {
  const clean = name.trim().replace(/[\s.]+$/, "");
  const dot = clean.lastIndexOf(".");
  return dot === -1 ? "" : clean.slice(dot + 1).toLowerCase();
}

export function checkUpload(file: { name: string; size: number }): UploadCheck {
  const ext = extensionOf(file.name);
  if ((BLOCKED_EXTENSIONS as readonly string[]).includes(ext)) {
    return {
      ok: false,
      message: `"${file.name}" can't be uploaded: .${ext} files are blocked for safety.`,
    };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, message: `"${file.name}" is too large. Files can be up to 25 MB each.` };
  }
  return { ok: true };
}
