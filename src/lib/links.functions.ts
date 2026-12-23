import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { checkReachable, fetchPreview } from "@/lib/link-preview.server";
import type { LinkPreview } from "@/lib/link-metadata";
import { normalizeHttpUrl } from "@/lib/url-safety";

type PreviewResult = { ok: true; url: string; preview: LinkPreview } | { ok: false; error: string };

// Signed-in only, so the fetcher can't be used by strangers as a proxy.
export const fetchLinkPreview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ url: z.string().min(1).max(2048) }).parse(data))
  .handler(async ({ data }): Promise<PreviewResult> => {
    const normalized = normalizeHttpUrl(data.url);
    if (!normalized.ok) return { ok: false, error: normalized.reason };
    try {
      return { ok: true, url: normalized.url, preview: await fetchPreview(normalized.url) };
    } catch {
      return { ok: false, error: "We couldn't read that page, so fill in the details yourself." };
    }
  });

type CheckResult = { ok: true; works: boolean } | { ok: false; error: string };

export const checkLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ linkId: z.uuid() }).parse(data))
  .handler(async ({ data, context }): Promise<CheckResult> => {
    // Read through the caller's own access: someone else's link is simply not found.
    const { data: link, error } = await context.supabase
      .from("links")
      .select("id, url")
      .eq("id", data.linkId)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error || !link) return { ok: false, error: "That link no longer exists." };
    const normalized = normalizeHttpUrl(link.url);
    const works = normalized.ok ? await checkReachable(normalized.url) : false;
    const { error: saveError } = await context.supabase
      .from("links")
      .update({ last_checked_at: new Date().toISOString(), last_check_ok: works })
      .eq("id", link.id);
    if (saveError) return { ok: false, error: "The check ran but couldn't be saved." };
    return { ok: true, works };
  });
