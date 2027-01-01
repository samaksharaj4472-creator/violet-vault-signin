import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { supabase } from "@/integrations/supabase/client";

// The database checks the password and only releases folders and links to a session holding a live
// pass. This file keeps the pass in memory for one tab, so a reload or a new tab always asks again.

const PASS_MS = 15 * 60 * 1000;
const RENEW_AFTER_MS = 4 * 60 * 1000;
export const VAULT_IDLE_MS = 2 * 60 * 1000;

interface Pass {
  userId: string;
  id: string;
  renewedAt: number;
  lastActivityAt: number;
}

let pass: Pass | null = null;
const listeners = new Set<() => void>();

function setPass(next: Pass | null) {
  pass = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isVaultUnlocked(userId: string): boolean {
  return pass?.userId === userId;
}

export function useVaultUnlocked(userId: string): boolean {
  return useSyncExternalStore(
    subscribe,
    () => isVaultUnlocked(userId),
    () => false,
  );
}

export const vaultHasPasswordQueryOptions = (userId: string) =>
  queryOptions({
    queryKey: ["vault-has-password", userId],
    queryFn: async (): Promise<boolean> => {
      const { data, error } = await supabase.rpc("vault_has_password");
      if (error) throw new Error("Could not check the vault lock");
      return data;
    },
  });

/** The reminder the person wrote for themselves, or null. Readable while the vault is locked. */
export const vaultHintQueryOptions = (userId: string) =>
  queryOptions({
    queryKey: ["vault-hint", userId],
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await supabase.rpc("vault_password_hint");
      if (error) throw new Error("Could not load the password hint");
      return data;
    },
  });

/** Locks this tab: forgets the pass, clears vault items from memory and ends the pass in the database. */
export async function lockVault(queryClient: QueryClient): Promise<void> {
  const ended = pass;
  if (!ended) return;
  setPass(null);
  // Undo messages show item names, so they go too.
  toast.dismiss();
  for (const key of ["folders", "links", "trash"]) queryClient.removeQueries({ queryKey: [key] });
  await supabase.rpc("lock_vault", { _unlock_id: ended.id });
}

/** Interaction, not background requests or focus, keeps this tab unlocked. */
export function watchVaultInactivity(queryClient: QueryClient): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const clear = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const check = () => {
    clear();
    if (!pass) return;
    const remaining = VAULT_IDLE_MS - (Date.now() - pass.lastActivityAt);
    if (remaining <= 0) {
      // lockVault hides the contents immediately, even if the network is unavailable.
      void lockVault(queryClient).catch(() => undefined);
      return;
    }
    timer = setTimeout(check, remaining);
  };
  const activity = () => {
    // Check before resetting: the first interaction after sleep must not revive an expired pass.
    check();
    if (!pass || document.visibilityState === "hidden") return;
    pass.lastActivityAt = Date.now();
    check();
  };
  const events = ["pointermove", "pointerdown", "keydown", "scroll", "wheel", "touchstart"] as const;
  for (const event of events) document.addEventListener(event, activity, { capture: true, passive: true });
  document.addEventListener("visibilitychange", check);
  window.addEventListener("focus", check);
  const unsubscribe = subscribe(check);
  check();
  return () => {
    clear();
    unsubscribe();
    for (const event of events) document.removeEventListener(event, activity, true);
    document.removeEventListener("visibilitychange", check);
    window.removeEventListener("focus", check);
  };
}

/** Called regularly while the app is open: keeps the pass alive, or locks when it has run out. */
export async function keepVaultOpen(queryClient: QueryClient): Promise<void> {
  const current = pass;
  if (!current) return;
  const now = Date.now();
  if (now - current.lastActivityAt >= VAULT_IDLE_MS) return lockVault(queryClient);
  if (now - current.renewedAt >= PASS_MS) return lockVault(queryClient);
  if (now - current.renewedAt < RENEW_AFTER_MS) return;
  const { data, error } = await supabase.rpc("extend_vault_unlock", { _unlock_id: current.id });
  // Offline: keep going until the pass runs out by itself.
  if (error || pass !== current) return;
  if (data) current.renewedAt = now;
  else await lockVault(queryClient);
}

const MIN_LENGTH = 8;
export const PASSWORD_RULE = `At least ${MIN_LENGTH} characters.`;

/** Null when the new password can be used, otherwise what to fix. */
export function newPasswordProblem(password: string, repeated: string): string | null {
  if ([...password].length < MIN_LENGTH) return `Use at least ${MIN_LENGTH} characters.`;
  if (new TextEncoder().encode(password).length > 72) return "That password is too long. Use up to 72 characters.";
  if (password !== repeated) return "The two new passwords don't match.";
  return null;
}

export const HINT_MAX_LENGTH = 120;
const HINT_REVEALS = "Your hint can't contain the password itself.";

/** Null when the hint can be used, otherwise what to fix. An empty hint means no hint. */
export function hintProblem(hint: string, password: string): string | null {
  if (password !== "" && hint.toLowerCase().includes(password.toLowerCase())) return HINT_REVEALS;
  if ([...hint.trim()].length > HINT_MAX_LENGTH) return `Keep the hint to ${HINT_MAX_LENGTH} characters.`;
  return null;
}

const replySchema = z.object({
  status: z.enum(["ok", "wrong", "blocked", "invalid", "not_set", "already_set", "hint_reveals", "hint_too_long"]),
  unlock_id: z.string().optional(),
  attempts_left: z.number().optional(),
  retry_seconds: z.number().optional(),
});
type Reply = z.infer<typeof replySchema>;

export type LockResult = { ok: true } | { ok: false; error: string };

const WRONG_PASSWORD = "That password isn't right.";
const UNREACHABLE = "Could not reach your vault. Check your connection and try again.";

function refusal(reply: Reply, wrong: string): LockResult {
  if (reply.status === "blocked") {
    const minutes = Math.max(1, Math.ceil((reply.retry_seconds ?? 60) / 60));
    return { ok: false, error: `Too many wrong tries. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.` };
  }
  if (reply.status === "wrong") {
    const left = reply.attempts_left ?? 0;
    const rest = left === 0 ? "No tries left for now." : `${left} ${left === 1 ? "try" : "tries"} left.`;
    return { ok: false, error: `${wrong} ${rest}` };
  }
  if (reply.status === "invalid") return { ok: false, error: `Choose a different password. ${PASSWORD_RULE}` };
  if (reply.status === "hint_reveals") return { ok: false, error: HINT_REVEALS };
  if (reply.status === "hint_too_long") return { ok: false, error: `Keep the hint to ${HINT_MAX_LENGTH} characters.` };
  if (reply.status === "already_set") return { ok: false, error: "Your vault already has a password." };
  return { ok: false, error: "Your vault doesn't have a password yet." };
}

function openWith(reply: Reply, userId: string, startedAt: number, wrong: string): LockResult {
  if (reply.status !== "ok" || !reply.unlock_id) return refusal(reply, wrong);
  setPass({ userId, id: reply.unlock_id, renewedAt: startedAt, lastActivityAt: startedAt });
  return { ok: true };
}

export async function unlockVault(userId: string, password: string): Promise<LockResult> {
  const startedAt = Date.now();
  const { data, error } = await supabase.rpc("unlock_vault", { _password: password });
  const reply = replySchema.safeParse(data);
  if (error || !reply.success) return { ok: false, error: UNREACHABLE };
  return openWith(reply.data, userId, startedAt, WRONG_PASSWORD);
}

export async function setVaultPassword(userId: string, password: string, hint: string): Promise<LockResult> {
  const startedAt = Date.now();
  const { data, error } = await supabase.rpc("set_vault_password", { _password: password, _hint: hint });
  const reply = replySchema.safeParse(data);
  if (error || !reply.success) return { ok: false, error: UNREACHABLE };
  return openWith(reply.data, userId, startedAt, "");
}

/** Saves the hint, or removes it when empty. The database checks the vault password first. */
export async function saveVaultHint(password: string, hint: string): Promise<LockResult> {
  const { data, error } = await supabase.rpc("set_vault_hint", { _password: password, _hint: hint });
  const reply = replySchema.safeParse(data);
  if (error || !reply.success) return { ok: false, error: UNREACHABLE };
  return reply.data.status === "ok" ? { ok: true } : refusal(reply.data, WRONG_PASSWORD);
}

/** The database checks the old password and replaces the hint, then ends every open pass, so the new one is asked for everywhere. */
export async function changeVaultPassword(
  oldPassword: string,
  newPassword: string,
  hint: string,
  queryClient: QueryClient,
): Promise<LockResult> {
  const { data, error } = await supabase.rpc("change_vault_password", {
    _old_password: oldPassword,
    _new_password: newPassword,
    _hint: hint,
  });
  const reply = replySchema.safeParse(data);
  if (error || !reply.success) return { ok: false, error: UNREACHABLE };
  if (reply.data.status !== "ok") return refusal(reply.data, "The old password isn't right.");
  await lockVault(queryClient);
  return { ok: true };
}
