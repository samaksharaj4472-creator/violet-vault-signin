import type { QueryClient } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { lockVault } from "@/lib/vault-lock";

// "local" ends this device's session; "global" ends every session for the account.
// Private data is dropped from memory before the session ends, so nothing refetches signed out.
export async function signOut(scope: "local" | "global", queryClient: QueryClient): Promise<{ ok: boolean }> {
  await lockVault(queryClient);
  await queryClient.cancelQueries();
  queryClient.clear();
  const { error } = await supabase.auth.signOut({ scope });
  return { ok: !error };
}
