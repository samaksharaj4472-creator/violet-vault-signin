import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
import { cleanSearchText, searchQueryOptions } from "@/lib/vault-search";
import { lockVault, unlockVault } from "@/lib/vault-lock";

const USER = "search-user";
let client: QueryClient;
beforeEach(async () => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  rpc.mockReturnValue(Promise.resolve({ data: null, error: null }));
  await lockVault(client);
  rpc.mockReset();
});
async function open() {
  rpc.mockResolvedValueOnce({ data: { status: "ok", unlock_id: "search-pass" }, error: null });
  await unlockVault(USER, "test password");
}
describe("private quick search", () => {
  it("trims searches and limits their length", () => {
    expect(cleanSearchText("  Work  ")).toBe("Work");
    expect(cleanSearchText("a".repeat(201))).toHaveLength(200);
    expect(cleanSearchText(null)).toBe("");
  });
  it("does not query a locked vault", async () => {
    expect((await client.fetchInfiniteQuery(searchQueryOptions(USER, "work"))).pages).toEqual([[]]);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("passes literal search text and paginates results", async () => {
    await open();
    rpc.mockReturnValue({ abortSignal: () => Promise.resolve({ data: [{ id: "found" }], error: null }) });
    expect((await client.fetchInfiniteQuery(searchQueryOptions(USER, "  100%_work  "))).pages).toEqual([[{ id: "found" }]]);
    expect(rpc).toHaveBeenCalledWith("search_vault", { _query: "100%_work", _offset: 0 });
    const options = searchQueryOptions(USER, "work");
    const full = Array.from({ length: 20 }, () => ({ id: "a", name: "A", kind: "folder", url: "", parent_id: "", location: "My Vault" }));
    expect(options.getNextPageParam?.(full, [full], 0, [0])).toBe(20);
    expect(options.getNextPageParam?.([], [full, []], 20, [0, 20])).toBeUndefined();
  });
  it("removes cached search results when the vault locks", async () => {
    await open();
    client.setQueryData(["links", USER, "search", "work"], { pages: [[{ name: "private" }]] });
    rpc.mockResolvedValue({ data: null, error: null });
    await lockVault(client);
    expect(client.getQueryData(["links", USER, "search", "work"])).toBeUndefined();
  });
  it("discards a result that arrives after locking", async () => {
    await open();
    let finish: ((value: { data: { id: string }[]; error: null }) => void) | undefined;
    rpc.mockReturnValueOnce({ abortSignal: () => new Promise((resolve) => { finish = resolve; }) });
    const request = client.fetchInfiniteQuery(searchQueryOptions(USER, "work"));
    rpc.mockResolvedValueOnce({ data: null, error: null });
    await lockVault(new QueryClient());
    finish?.({ data: [{ id: "private" }], error: null });
    expect((await request).pages).toEqual([[]]);
  });
});