import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDownUp, ChevronRight, FolderPlus, LayoutGrid, Link2, List, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FolderDialog } from "@/components/vault/FolderDialog";
import { LinkDialog } from "@/components/vault/LinkDialog";
import { MoveDialog } from "@/components/vault/MoveDialog";
import { VaultGate } from "@/components/vault/VaultGate";
import { FolderTile, LinkTile } from "@/components/vault/VaultItems";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { checkLink } from "@/lib/links.functions";
import {
  copyFolder,
  createFolder,
  createLink,
  foldersQueryOptions,
  linksQueryOptions,
  moveFolder,
  moveLink,
  recordLinkOpen,
  setFolderFavorite,
  setFolderTrashed,
  setLinkFavorite,
  setLinkTrashed,
  updateFolder,
  updateLink,
  type Folder,
  type LinkItem,
} from "@/lib/vault";
import { isVaultUnlocked, lockVault, vaultHasPasswordQueryOptions } from "@/lib/vault-lock";
import {
  breadcrumbsFor,
  buildVaultSearch,
  selfAndDescendantIds,
  sortItems,
  validateVaultSearch,
  type VaultSort,
} from "@/lib/vault-tree";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/vault")({
  validateSearch: validateVaultSearch,
  loaderDeps: ({ search }) => ({ folder: search.folder ?? null }),
  // Every time My Vault is opened it locks first; moving between its folders keeps it open.
  beforeLoad: ({ cause, context }) => {
    if (cause === "enter") void lockVault(context.queryClient);
  },
  loader: async ({ context, deps }) => {
    await context.queryClient.ensureQueryData(vaultHasPasswordQueryOptions(context.user.id));
    // Locked: the password screen shows first, and the items load after it.
    if (!isVaultUnlocked(context.user.id)) return;
    await Promise.all([
      context.queryClient.ensureQueryData(foldersQueryOptions(context.user.id)),
      context.queryClient.ensureQueryData(linksQueryOptions(context.user.id, deps.folder)),
    ]);
  },
  head: () => ({
    meta: [
      { title: "My Vault — Violet Vault" },
      { name: "description", content: "Your private files, folders and live links." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "My Vault — Violet Vault" },
      { property: "og:description", content: "Your private files, folders and live links." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  pendingComponent: VaultSkeleton,
  errorComponent: VaultError,
  notFoundComponent: () => <p className="text-sm text-muted-foreground">This page doesn't exist.</p>,
  component: LockedVaultPage,
});

type OpenDialog =
  | { kind: "folder"; folder: Folder | null }
  | { kind: "link"; link: LinkItem | null }
  | { kind: "move-folder"; folder: Folder }
  | { kind: "move-link"; link: LinkItem }
  | null;

const SORT_LABELS: Record<VaultSort, string> = { name: "Name", modified: "Last changed", newest: "Newest first" };

function LockedVaultPage() {
  const { user } = Route.useRouteContext();
  return (
    <VaultGate userId={user.id} loading={<VaultSkeleton />}>
      <VaultPage />
    </VaultGate>
  );
}

function VaultPage() {
  const { user } = Route.useRouteContext();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const folderId = search.folder ?? null;
  const view = search.view ?? "grid";
  const sort: VaultSort = search.sort ?? "name";

  const { data: folders } = useSuspenseQuery(foldersQueryOptions(user.id));
  const { data: links } = useSuspenseQuery(linksQueryOptions(user.id, folderId));
  const [dialog, setDialog] = useState<OpenDialog>(null);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["folders", user.id] }),
      queryClient.invalidateQueries({ queryKey: ["links", user.id] }),
      queryClient.invalidateQueries({ queryKey: ["trash", user.id] }),
    ]);

  const change = useMutation({
    mutationFn: (work: () => Promise<void>) => work(),
    onSuccess: refresh,
    onError: (error) => toast.error(error instanceof Error ? error.message : "Something went wrong"),
  });
  const run = async (work: () => Promise<void>, done?: string): Promise<boolean> => {
    try {
      await change.mutateAsync(work);
      if (done) toast.success(done);
      return true;
    } catch {
      return false;
    }
  };

  const checkLinkFn = useServerFn(checkLink);
  const check = useMutation({
    mutationFn: (linkId: string) => checkLinkFn({ data: { linkId } }),
    onSuccess: async (result) => {
      if (!result.ok) toast.error(result.error);
      else if (result.works) toast.success("This link works");
      else toast.error("This link isn't responding");
      await refresh();
    },
    onError: () => toast.error("Could not check the link. Try again."),
  });

  const opened = useMutation({ mutationFn: recordLinkOpen, onSuccess: refresh });

  const trail = folderId ? breadcrumbsFor(folders, folderId) : [];
  if (trail === null) {
    return (
      <div className="mx-auto max-w-5xl rounded-3xl border border-dashed border-border bg-surface px-6 py-14 text-center">
        <h1 className="text-xl font-semibold text-foreground">This folder isn't here</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">It may have been deleted or moved.</p>
        <Button asChild className="mt-5 rounded-full">
          <Link to="/vault">Back to My Vault</Link>
        </Button>
      </div>
    );
  }

  const current = trail.at(-1) ?? null;
  const childFolders = sortItems(
    folders.filter((folder) => folder.parentId === folderId),
    sort,
  );
  const sortedLinks = sortItems(links, sort);
  const empty = childFolders.length === 0 && sortedLinks.length === 0;

  const setSearch = (nextView: "grid" | "list", nextSort: VaultSort) =>
    void navigate({ to: ".", search: buildVaultSearch(folderId, nextView, nextSort), replace: true });

  const deleteFolder = async (folder: Folder) => {
    if (!(await run(() => setFolderTrashed(folder.id, true)))) return;
    toast(`"${folder.name}" deleted`, {
      action: { label: "Undo", onClick: () => void run(() => setFolderTrashed(folder.id, false), "Folder restored") },
    });
  };
  const deleteLink = async (link: LinkItem) => {
    if (!(await run(() => setLinkTrashed(link.id, true)))) return;
    toast(`"${link.name}" deleted`, {
      action: { label: "Undo", onClick: () => void run(() => setLinkTrashed(link.id, false), "Link restored") },
    });
  };
  const copyUrl = async (link: LinkItem) => {
    try {
      await navigator.clipboard.writeText(link.url);
      toast.success("URL copied");
    } catch {
      toast.error("Could not copy the URL");
    }
  };

  return (
    <div className="mx-auto max-w-6xl rise-in">
      <nav aria-label="Breadcrumb">
        <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
          <li>
            <Link
              to="/vault"
              search={buildVaultSearch(null, view, sort)}
              className="rounded-md px-1 font-medium text-primary hover:underline focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden"
            >
              My Vault
            </Link>
          </li>
          {trail.map((folder) => (
            <li key={folder.id} className="flex min-w-0 items-center gap-1">
              <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
              {folder.id === folderId ? (
                <span aria-current="page" className="max-w-40 truncate px-1 text-foreground">
                  {folder.name}
                </span>
              ) : (
                <Link
                  to="/vault"
                  search={buildVaultSearch(folder.id, view, sort)}
                  className="max-w-40 truncate rounded-md px-1 hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden"
                >
                  {folder.name}
                </Link>
              )}
            </li>
          ))}
        </ol>
      </nav>

      <header className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <h1 className="truncate text-3xl font-semibold text-foreground md:text-4xl">{current?.name ?? "My Vault"}</h1>
        <div className="flex shrink-0 items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="rounded-full" aria-label={`Sort: ${SORT_LABELS[sort]}`}>
                <ArrowDownUp className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">{SORT_LABELS[sort]}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44 rounded-xl">
              <DropdownMenuRadioGroup
                value={sort}
                onValueChange={(value) => {
                  if (value === "name" || value === "modified" || value === "newest") setSearch(view, value);
                }}
              >
                {(Object.keys(SORT_LABELS) as VaultSort[]).map((value) => (
                  <DropdownMenuRadioItem key={value} value={value}>
                    {SORT_LABELS[value]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <div role="group" aria-label="View" className="flex rounded-full border border-border bg-card p-0.5">
            {(
              [
                { value: "grid", label: "Grid view", icon: LayoutGrid },
                { value: "list", label: "List view", icon: List },
              ] as const
            ).map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                aria-label={label}
                aria-pressed={view === value}
                onClick={() => setSearch(value, sort)}
                className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden aria-pressed:bg-accent aria-pressed:text-accent-foreground"
              >
                <Icon className="size-4" aria-hidden="true" />
              </button>
            ))}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button className="fixed right-4 bottom-20 z-30 size-14 rounded-full shadow-glow md:static md:h-9 md:w-auto md:px-4 md:shadow-none">
                <Plus className="size-5 md:size-4" aria-hidden="true" />
                <span className="sr-only md:not-sr-only">New</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 rounded-xl">
              <DropdownMenuItem onSelect={() => setDialog({ kind: "folder", folder: null })}>
                <FolderPlus className="size-4" aria-hidden="true" />
                Folder
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setDialog({ kind: "link", link: null })}>
                <Link2 className="size-4" aria-hidden="true" />
                Live Link
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {empty ? (
        <section className="mt-8 rounded-3xl border border-dashed border-border bg-surface px-6 py-14 text-center">
          <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-gradient-primary text-primary-foreground shadow-glow">
            <FolderPlus className="size-7" aria-hidden="true" />
          </span>
          <h2 className="mt-5 text-xl font-semibold text-foreground">
            {current ? "This folder is empty" : "Your vault is empty"}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Add a folder to organise things, or save a website as a Live Link that opens in one click.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button className="rounded-full" onClick={() => setDialog({ kind: "folder", folder: null })}>
              <FolderPlus className="size-4" aria-hidden="true" />
              New folder
            </Button>
            <Button variant="outline" className="rounded-full" onClick={() => setDialog({ kind: "link", link: null })}>
              <Link2 className="size-4" aria-hidden="true" />
              New Live Link
            </Button>
          </div>
        </section>
      ) : (
        <div className="mt-6 grid gap-8">
          {childFolders.length > 0 ? (
            <section aria-labelledby="vault-folders">
              <h2 id="vault-folders" className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Folders
              </h2>
              <ul className={cn("mt-3 grid gap-3", view === "grid" && "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4")}>
                {childFolders.map((folder) => (
                  <FolderTile
                    key={folder.id}
                    folder={folder}
                    view={view}
                    search={buildVaultSearch(folder.id, view, sort)}
                    onToggleFavorite={() => void run(() => setFolderFavorite(folder.id, !folder.isFavorite), folder.isFavorite ? "Removed from favorites" : "Added to favorites")}
                    onEdit={() => setDialog({ kind: "folder", folder })}
                    onMove={() => setDialog({ kind: "move-folder", folder })}
                    onCopy={() => void run(() => copyFolder(folder.id, folder.parentId, `${folder.name} copy`.slice(0, 120)), "Folder copied")}
                    onDelete={() => void deleteFolder(folder)}
                  />
                ))}
              </ul>
            </section>
          ) : null}
          {sortedLinks.length > 0 ? (
            <section aria-labelledby="vault-links">
              <h2 id="vault-links" className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Live Links
              </h2>
              <ul className={cn("mt-3 grid gap-3", view === "grid" && "sm:grid-cols-2 lg:grid-cols-3")}>
                {sortedLinks.map((link) => (
                  <LinkTile
                    key={link.id}
                    link={link}
                    view={view}
                    onOpen={() => opened.mutate(link.id)}
                    onToggleFavorite={() => void run(() => setLinkFavorite(link.id, !link.isFavorite), link.isFavorite ? "Removed from favorites" : "Added to favorites")}
                    onEdit={() => setDialog({ kind: "link", link })}
                    onCopyUrl={() => void copyUrl(link)}
                    onMove={() => setDialog({ kind: "move-link", link })}
                    onCheck={() => {
                      toast("Checking the link…");
                      check.mutate(link.id);
                    }}
                    onDelete={() => void deleteLink(link)}
                  />
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      )}

      {dialog?.kind === "folder" ? (
        <FolderDialog
          initial={dialog.folder}
          onClose={() => setDialog(null)}
          onSave={(input) => {
            const existing = dialog.folder;
            return existing
              ? run(() => updateFolder(existing.id, input), "Folder saved")
              : run(() => createFolder(folderId, input), "Folder created");
          }}
        />
      ) : null}
      {dialog?.kind === "link" ? (
        <LinkDialog
          initial={dialog.link}
          onClose={() => setDialog(null)}
          onSave={(input) => {
            const existing = dialog.link;
            return existing
              ? run(() => updateLink(existing.id, input), "Link saved")
              : run(() => createLink(folderId, input), "Live Link saved");
          }}
        />
      ) : null}
      {dialog?.kind === "move-folder" ? (
        <MoveDialog
          itemName={dialog.folder.name}
          folders={folders}
          exclude={selfAndDescendantIds(folders, dialog.folder.id)}
          currentParentId={dialog.folder.parentId}
          onClose={() => setDialog(null)}
          onMove={(targetId) => run(() => moveFolder(dialog.folder.id, targetId), "Folder moved")}
        />
      ) : null}
      {dialog?.kind === "move-link" ? (
        <MoveDialog
          itemName={dialog.link.name}
          folders={folders}
          exclude={new Set()}
          currentParentId={dialog.link.folderId}
          onClose={() => setDialog(null)}
          onMove={(targetId) => run(() => moveLink(dialog.link.id, targetId), "Link moved")}
        />
      ) : null}
    </div>
  );
}

function VaultSkeleton() {
  return (
    <div className="mx-auto max-w-6xl">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="mt-3 h-10 w-56" />
      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((item) => (
          <Skeleton key={item} className="h-24 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

function VaultError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="mx-auto max-w-sm py-16 text-center">
      <h1 className="text-xl font-semibold">Your vault didn't load</h1>
      <p className="mt-2 text-sm text-muted-foreground">Check your connection and try again.</p>
      <Button
        className="mt-5 rounded-full"
        onClick={() => {
          void router.invalidate();
          reset();
        }}
      >
        Try again
      </Button>
    </div>
  );
}
