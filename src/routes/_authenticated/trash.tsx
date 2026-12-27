import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { Globe, RotateCcw, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { VaultGate } from "@/components/vault/VaultGate";
import { folderColorVar, folderIcon } from "@/components/vault/appearance";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatRelative } from "@/lib/format";
import { hostnameOf } from "@/lib/url-safety";
import {
  deleteFolderForever,
  deleteLinkForever,
  emptyTrash,
  foldersQueryOptions,
  restoreFolder,
  restoreLink,
  trashQueryOptions,
} from "@/lib/vault";
import { isVaultUnlocked, vaultHasPasswordQueryOptions } from "@/lib/vault-lock";
import { TRASH_DAYS, daysUntilPurge, isReachable } from "@/lib/vault-tree";

export const Route = createFileRoute("/_authenticated/trash")({
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(vaultHasPasswordQueryOptions(context.user.id));
    // Locked: the password screen shows first, and the items load after it.
    if (!isVaultUnlocked(context.user.id)) return;
    await Promise.all([
      context.queryClient.ensureQueryData(foldersQueryOptions(context.user.id)),
      context.queryClient.ensureQueryData(trashQueryOptions(context.user.id)),
    ]);
  },
  head: () => ({
    meta: [
      { title: "Trash — Violet Vault" },
      { name: "description", content: "Deleted folders and live links, kept for 30 days." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Trash — Violet Vault" },
      { property: "og:description", content: "Deleted folders and live links, kept for 30 days." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  pendingComponent: TrashSkeleton,
  errorComponent: TrashError,
  notFoundComponent: () => <p className="text-sm text-muted-foreground">This page doesn't exist.</p>,
  component: LockedTrashPage,
});

type Confirm = { kind: "folder" | "link"; id: string; name: string } | { kind: "all" } | null;

function timeLeft(trashedAt: string): string {
  const days = daysUntilPurge(trashedAt);
  if (days <= 1) return "removed for good within a day";
  return `${days} days left`;
}

function LockedTrashPage() {
  const { user } = Route.useRouteContext();
  return (
    <VaultGate userId={user.id} loading={<TrashSkeleton />}>
      <TrashPage />
    </VaultGate>
  );
}

function TrashPage() {
  const { user } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const { data: liveFolders } = useSuspenseQuery(foldersQueryOptions(user.id));
  const { data: trash } = useSuspenseQuery(trashQueryOptions(user.id));
  const [confirm, setConfirm] = useState<Confirm>(null);

  const change = useMutation({
    mutationFn: ({ work }: { work: () => Promise<void>; done: string }) => work(),
    onSuccess: async (_data, { done }) => {
      toast.success(done);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["trash", user.id] }),
        queryClient.invalidateQueries({ queryKey: ["folders", user.id] }),
        queryClient.invalidateQueries({ queryKey: ["links", user.id] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Something went wrong"),
  });

  // When the folder an item lived in is gone or still in the trash, it comes back at the top of the vault.
  const restoredTo = (toTop: boolean, name: string) => (toTop ? `"${name}" restored to My Vault` : `"${name}" restored`);

  const empty = trash.folders.length === 0 && trash.links.length === 0;

  const confirmDelete = () => {
    if (!confirm) return;
    if (confirm.kind === "all") change.mutate({ work: () => emptyTrash(user.id), done: "Trash emptied" });
    else if (confirm.kind === "folder") change.mutate({ work: () => deleteFolderForever(confirm.id), done: `"${confirm.name}" deleted forever` });
    else change.mutate({ work: () => deleteLinkForever(confirm.id), done: `"${confirm.name}" deleted forever` });
    setConfirm(null);
  };

  return (
    <div className="mx-auto max-w-4xl rise-in">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-3xl font-semibold text-foreground md:text-4xl">Trash</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Deleted items stay here for {TRASH_DAYS} days, then they are removed for good.
          </p>
        </div>
        {empty ? null : (
          <Button variant="outline" className="shrink-0 rounded-full" disabled={change.isPending} onClick={() => setConfirm({ kind: "all" })}>
            <Trash2 className="size-4" aria-hidden="true" />
            Empty trash
          </Button>
        )}
      </header>

      {empty ? (
        <section className="mt-8 rounded-3xl border border-dashed border-border bg-surface px-6 py-14 text-center">
          <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-secondary text-secondary-foreground">
            <Trash2 className="size-7" aria-hidden="true" />
          </span>
          <h2 className="mt-5 text-xl font-semibold text-foreground">Trash is empty</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Folders and Live Links you delete will wait here, so you can bring them back.
          </p>
        </section>
      ) : (
        <ul className="mt-6 grid gap-3">
          {trash.folders.map((folder) => {
            const Icon = folderIcon(folder.icon);
            const color = folderColorVar(folder.color);
            const toTop = !isReachable(liveFolders, folder.parentId);
            return (
              <TrashRow
                key={folder.id}
                name={folder.name}
                detail={`Folder · deleted ${formatRelative(folder.trashedAt)} · ${timeLeft(folder.trashedAt)}`}
                busy={change.isPending}
                icon={
                  <span
                    className="flex size-11 shrink-0 items-center justify-center rounded-xl"
                    style={{ color, backgroundColor: `color-mix(in oklab, ${color} 14%, transparent)` }}
                  >
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                }
                onRestore={() => change.mutate({ work: () => restoreFolder(folder.id, toTop), done: restoredTo(toTop, folder.name) })}
                onDelete={() => setConfirm({ kind: "folder", id: folder.id, name: folder.name })}
              />
            );
          })}
          {trash.links.map((link) => {
            const toTop = !isReachable(liveFolders, link.folderId);
            return (
              <TrashRow
                key={link.id}
                name={link.name}
                detail={`${hostnameOf(link.url)} · deleted ${formatRelative(link.trashedAt)} · ${timeLeft(link.trashedAt)}`}
                busy={change.isPending}
                icon={
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
                    <Globe className="size-5" aria-hidden="true" />
                  </span>
                }
                onRestore={() => change.mutate({ work: () => restoreLink(link.id, toTop), done: restoredTo(toTop, link.name) })}
                onDelete={() => setConfirm({ kind: "link", id: link.id, name: link.name })}
              />
            );
          })}
        </ul>
      )}

      <AlertDialog open={confirm !== null} onOpenChange={(open) => (open ? undefined : setConfirm(null))}>
        <AlertDialogContent className="rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.kind === "all" ? "Empty the trash?" : `Delete "${confirm?.name ?? ""}" forever?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.kind === "all"
                ? "Everything in the trash will be removed for good. This can't be undone."
                : confirm?.kind === "folder"
                  ? "The folder and everything inside it will be removed for good. This can't be undone."
                  : "This Live Link will be removed for good. This can't be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="rounded-full bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={confirmDelete}
            >
              {confirm?.kind === "all" ? "Empty trash" : "Delete forever"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

interface TrashRowProps {
  name: string;
  detail: string;
  icon: ReactNode;
  busy: boolean;
  onRestore: () => void;
  onDelete: () => void;
}

function TrashRow({ name, detail, icon, busy, onRestore, onDelete }: TrashRowProps) {
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-panel">
      {icon}
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold text-foreground">{name}</span>
        <span className="block truncate text-xs text-muted-foreground">{detail}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1">
        <Button variant="outline" size="sm" className="rounded-full" disabled={busy} onClick={onRestore} aria-label={`Restore ${name}`}>
          <RotateCcw className="size-4" aria-hidden="true" />
          <span className="hidden sm:inline">Restore</span>
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-9 rounded-full text-destructive hover:bg-destructive/10 hover:text-destructive"
          disabled={busy}
          onClick={onDelete}
          aria-label={`Delete ${name} forever`}
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </Button>
      </span>
    </li>
  );
}

function TrashSkeleton() {
  return (
    <div className="mx-auto max-w-4xl">
      <Skeleton className="h-10 w-40" />
      <div className="mt-8 grid gap-3">
        {[0, 1, 2].map((item) => (
          <Skeleton key={item} className="h-16 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

function TrashError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="mx-auto max-w-sm py-16 text-center">
      <h1 className="text-xl font-semibold">Your trash didn't load</h1>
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
