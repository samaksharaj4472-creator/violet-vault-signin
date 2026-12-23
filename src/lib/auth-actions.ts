import { supabase } from "@/integrations/supabase/client";

// "local" ends this device's session; "global" ends every session for the account.
export async function signOut(scope: "local" | "global"): Promise<{ ok: boolean }> {
  const { error } = await supabase.auth.signOut({ scope });
  return { ok: !error };
}
