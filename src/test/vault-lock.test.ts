import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));

import { changeVaultPassword, hintProblem, isVaultUnlocked, lockVault, newPasswordProblem, unlockVault } from "@/lib/vault-lock";
import { Route } from "@/routes/_authenticated/vault";

const USER = "user-1";
let queryClient: QueryClient;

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
