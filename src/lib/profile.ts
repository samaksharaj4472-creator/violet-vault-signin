import { queryOptions } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";

export interface Profile {
  id: string;
  email: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  storageUsedBytes: number;
  storageLimitBytes: number;
}

export const profileQueryOptions = (userId: string) =>
  queryOptions({
    queryKey: ["profile", userId],
    queryFn: async (): Promise<Profile | null> => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, email, display_name, avatar_url, storage_used_bytes, storage_limit_bytes")
        .eq("id", userId)
        .maybeSingle();
      if (error) throw new Error("Could not load your profile");
      if (!data) return null;
      return {
        id: data.id,
        email: data.email,
        displayName: data.display_name,
        avatarUrl: data.avatar_url,
        storageUsedBytes: Number(data.storage_used_bytes),
        storageLimitBytes: Number(data.storage_limit_bytes),
      };
    },
  });
