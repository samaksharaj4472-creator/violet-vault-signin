import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));

import { changeVaultPassword, hintProblem, isVaultUnlocked, keepVaultOpen, lockVault, newPasswordProblem, unlockVault, watchVaultInactivity } from "@/lib/vault-lock";
import { Route } from "@/routes/_authenticated/vault";

const USER = "user-1";
let queryClient: QueryClient;
let stopWatching: (() => void) | undefined;

afterEach(() => {
  stopWatching?.();
  stopWatching = undefined;
  vi.useRealTimers();
});

beforeEach(async () => {
  queryClient = new QueryClient();
  rpc.mockReset().mockResolvedValue({ data: null, error: null });
  await lockVault(queryClient);
});

async function open() {
  rpc.mockResolvedValueOnce({ data: { status: "ok", unlock_id: "pass-1" }, error: null });
  await unlockVault(USER, "right password");
}

describe("vault lock", () => {
  it("locks exactly after two minutes idle and clears private contents", async () => {
    vi.useFakeTimers();
    stopWatching = watchVaultInactivity(queryClient);
    await open();
    for (const key of ["folders", "links", "trash"]) queryClient.setQueryData([key, USER], ["private"]);
    vi.advanceTimersByTime(119_999);
    expect(isVaultUnlocked(USER)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(isVaultUnlocked(USER)).toBe(false);
    for (const key of ["folders", "links", "trash"]) expect(queryClient.getQueryData([key, USER])).toBeUndefined();
    expect(rpc).toHaveBeenCalledWith("lock_vault", { _unlock_id: "pass-1" });
  });

  it.each(["pointermove", "pointerdown", "keydown", "scroll", "wheel", "touchstart"])("restarts the two-minute countdown on %s", async (event) => {
    vi.useFakeTimers();
    stopWatching = watchVaultInactivity(queryClient);
    await open();
    vi.advanceTimersByTime(90_000);
    document.dispatchEvent(new Event(event));
    vi.advanceTimersByTime(119_999);
    expect(isVaultUnlocked(USER)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(isVaultUnlocked(USER)).toBe(false);
  });

  it("locks before interaction can revive a pass after sleep", async () => {
    vi.useFakeTimers();
    stopWatching = watchVaultInactivity(queryClient);
    await open();
    vi.setSystemTime(Date.now() + 120_000);
    document.dispatchEvent(new Event("pointerdown"));
    expect(isVaultUnlocked(USER)).toBe(false);
  });

  it("focus and visibility changes do not count as interaction", async () => {
    vi.useFakeTimers();
    stopWatching = watchVaultInactivity(queryClient);
    await open();
    vi.advanceTimersByTime(90_000);
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(30_000);
    expect(isVaultUnlocked(USER)).toBe(false);
  });

  it("background renewal cannot keep an idle vault open", async () => {
    vi.useFakeTimers();
    await open();
    vi.setSystemTime(Date.now() + 120_000);
    await keepVaultOpen(queryClient);
    expect(isVaultUnlocked(USER)).toBe(false);
    expect(rpc).not.toHaveBeenCalledWith("extend_vault_unlock", expect.anything());
  });

  it("opens only with the right password", async () => {
    rpc.mockResolvedValueOnce({ data: { status: "wrong", attempts_left: 4 }, error: null });
    expect((await unlockVault(USER, "wrong password")).ok).toBe(false);
    expect(isVaultUnlocked(USER)).toBe(false);

    await open();
    expect(isVaultUnlocked(USER)).toBe(true);
    expect(isVaultUnlocked("someone-else")).toBe(false);
  });

  it("asks again whenever My Vault is opened, but not while moving between folders", async () => {
    const beforeLoad = Route.options.beforeLoad as unknown as (options: object) => void;
    await open();
    queryClient.setQueryData(["folders", USER], [{ name: "Private" }]);

    beforeLoad({ cause: "stay", context: { queryClient } });
    expect(isVaultUnlocked(USER)).toBe(true);

    beforeLoad({ cause: "enter", context: { queryClient } });
    expect(isVaultUnlocked(USER)).toBe(false);
    expect(queryClient.getQueryData(["folders", USER])).toBeUndefined();
  });

  it("refuses a password change when the old password is wrong", async () => {
    rpc.mockResolvedValueOnce({ data: { status: "wrong", attempts_left: 4 }, error: null });
    const result = await changeVaultPassword("not the old one", "new password", "", queryClient);
    expect(result).toEqual({ ok: false, error: "The old password isn't right. 4 tries left." });
  });

  it("asks for a usable new password, typed the same twice", () => {
    expect(newPasswordProblem("short", "short")).not.toBeNull();
    expect(newPasswordProblem("long enough", "long enougj")).not.toBeNull();
    expect(newPasswordProblem("long enough", "long enough")).toBeNull();
  });

  it("refuses a hint that gives the password away", () => {
    expect(hintProblem("it is Blue-Tiger-9", "blue-tiger-9")).not.toBeNull();
    expect(hintProblem("my favourite animal", "blue-tiger-9")).toBeNull();
    expect(hintProblem("", "blue-tiger-9")).toBeNull();
  });
});
