import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, useLocation, useNavigate } from "@tanstack/react-router";
import { Folder, Link2, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Command, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useVaultUnlocked } from "@/lib/vault-lock";
import { searchQueryOptions } from "@/lib/vault-search";
import { recordLinkOpen } from "@/lib/vault";
import { isHttpUrl } from "@/lib/url-safety";

const authRoute = getRouteApi("/_authenticated");

export function QuickSearch({ userId }: { userId: string }) {
  const unlocked = useVaultUnlocked(userId);
  const { searchText } = authRoute.useSearch();
  const update = useNavigate();
  const locationSearch = useLocation({ select: (location) => location.search });
  const pathname = useLocation({ select: (location) => location.pathname });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const open = searchText !== undefined;
  const text = searchText ?? "";
  const [debounced, setDebounced] = useState(text);
  const setText = (value: string | undefined) => {
    const { searchText: _removed, ...rest } = locationSearch;
    const to = pathname === "/settings" || pathname === "/favorites" || pathname === "/trash" || pathname === "/change-password" ? pathname : "/vault";
    void update({ to, search: () => value === undefined ? rest : { ...rest, searchText: value.slice(0, 200) }, replace: true });
  };
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(text), 250);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setText(open ? undefined : "");
      }
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  });
  const results = useInfiniteQuery({ ...searchQueryOptions(userId, debounced), enabled: open && unlocked && debounced.trim() !== "" });
  const opened = useMutation({ mutationFn: recordLinkOpen, onSuccess: () => queryClient.invalidateQueries({ queryKey: ["links", userId] }) });
  const rows = unlocked ? results.data?.pages.flat() ?? [] : [];
  const pending = text !== debounced || results.isFetching;

  return (
    <>
      <Button variant="outline" onClick={() => setText("")} aria-label="Search vault" className="rounded-full text-muted-foreground">
        <Search className="size-4" aria-hidden="true" />
        <span className="hidden sm:inline">Search vault</span>
        <kbd className="ml-4 hidden text-xs md:inline">Ctrl / ⌘ K</kbd>
      </Button>
      <Dialog open={open} onOpenChange={(next) => setText(next ? "" : undefined)}>
        <DialogContent className="max-w-[calc(100%-2rem)] overflow-hidden rounded-2xl p-0 sm:max-w-xl">
          <DialogTitle className="sr-only">Search your vault</DialogTitle>
          <DialogDescription className="sr-only">Find folders and Live Links by name, tag, or website address.</DialogDescription>
          <Command shouldFilter={false}>
            <CommandInput aria-label="Search folders and Live Links" placeholder="Search by name, tag, or website…" value={text} onValueChange={setText} maxLength={200} className="pr-10" />
            {!unlocked ? (
              <div className="p-6 text-center text-sm text-muted-foreground">
                <p>Unlock My Vault to search your private items.</p>
                <Button variant="outline" className="mt-4 rounded-full" onClick={() => { setText(undefined); void navigate({ to: "/vault" }); }}>Go to My Vault</Button>
              </div>
            ) : (
              <>
                <CommandList aria-label="Vault search results" className="max-h-[50vh] p-2">
                  {!text.trim() ? <p className="p-6 text-center text-sm text-muted-foreground">Search across all folders and Live Links.</p> : null}
                  {text.trim() && pending ? <p role="status" className="px-3 py-2 text-sm text-muted-foreground">Searching…</p> : null}
                  {results.isError ? <div role="alert" className="p-4 text-sm text-destructive">Could not search your vault. <button className="underline" onClick={() => void results.refetch()}>Try again</button></div> : null}
                  {text.trim() && !pending && !results.isError && rows.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">No matches. Try a different name, tag, or website.</p> : null}
                  {rows.map((item) => {
                    const anchorId = `search-link-${item.id}`;
                    const content = <><span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">{item.kind === "folder" ? <Folder className="size-4" /> : <Link2 className="size-4" />}</span><span className="min-w-0 flex-1"><span className="block truncate font-medium">{item.name}</span><span className="block truncate text-xs text-muted-foreground">{item.location}{item.kind === "link" ? ` · ${item.url}` : ""}</span></span><span className="shrink-0 text-xs text-muted-foreground">{item.kind === "folder" ? "Folder" : "Live Link"}</span></>;
                    return <CommandItem key={`${item.kind}-${item.id}`} value={`${item.kind}-${item.id}`} className="rounded-xl p-3" onSelect={() => {
                      if (item.kind === "folder") void navigate({ to: "/vault", search: { folder: item.id } });
                      else document.getElementById(anchorId)?.click();
                    }}>
                      {item.kind === "link" && isHttpUrl(item.url) ? <a id={anchorId} href={item.url} target="_blank" rel="noopener noreferrer" className="flex w-full min-w-0 items-center gap-3" onClick={(event) => { event.stopPropagation(); opened.mutate(item.id); setText(undefined); }}>{content}</a> : <div className="flex w-full min-w-0 items-center gap-3">{content}</div>}
                    </CommandItem>;
                  })}
                </CommandList>
                {results.hasNextPage ? <Button variant="ghost" disabled={results.isFetchingNextPage} onClick={() => void results.fetchNextPage()}>Load more results</Button> : null}
                <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">↑ ↓ to choose · Enter to open · Esc to close</p>
              </>
            )}
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}