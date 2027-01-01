import { infiniteQueryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { isVaultUnlocked } from "@/lib/vault-lock";

export function cleanSearchText(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, 200) : "";
}

export function searchQueryOptions(userId: string, text: string) {
  const query = cleanSearchText(text);
  return infiniteQueryOptions({
    queryKey: ["links", userId, "search", query],
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) => {
      if (!isVaultUnlocked(userId) || !query) return [];
      const { data, error } = await supabase.rpc("search_vault", { _query: query, _offset: pageParam }).abortSignal(signal);
      if (error) throw new Error("Could not search your vault. Try again.");
      // A request finishing after auto-lock must not put private results back on screen.
      return isVaultUnlocked(userId) ? (data ?? []) : [];
    },
    getNextPageParam: (lastPage, pages) => lastPage.length === 20 ? pages.reduce((count, page) => count + page.length, 0) : undefined,
    gcTime: 0,
  });
}