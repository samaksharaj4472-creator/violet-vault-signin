import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { Star } from "lucide-react";
import { toast } from "sonner";

import { VaultGate } from "@/components/vault/VaultGate";
import { FolderTile, LinkTile } from "@/components/vault/VaultItems";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  favoriteLinksQueryOptions,
  foldersQueryOptions,
  recordLinkOpen,
  setFolderFavorite,
  setLinkFavorite,
  type LinkItem,
} from "@/lib/vault";
import { isVaultUnlocked, vaultHasPasswordQueryOptions } from "@/lib/vault-lock";
import { isReachable, sortItems } from "@/lib/vault-tree";

export const Route = createFileRoute("/_authenticated/favorites")({
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(vaultHasPasswordQueryOptions(context.user.id));
    // Locked: the password screen shows first, and the items load after it.
    if (!isVaultUnlocked(context.user.id)) return;
    await Promise.all([
      context.queryClient.ensureQueryData(foldersQueryOptions(context.user.id)),
      context.queryClient.ensureQueryData(favoriteLinksQueryOptions(context.user.id)),
    ]);
  },
  head: () => ({
    meta: [
      { title: "Favorites — Violet Vault" },
      { name: "description", content: "The folders and live links you marked as favorites." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Favorites — Violet Vault" },
      { property: "og:description", content: "The folders and live links you marked as favorites." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  pendingComponent: FavoritesSkeleton,
  errorComponent: FavoritesError,
  notFoundComponent: () => <p className="text-sm text-muted-foreground">This page doesn't exist.</p>,
  component: LockedFavoritesPage,
});

function LockedFavoritesPage() {
  const { user } = Route.useRouteContext();
  return (
    <VaultGate userId={user.id} loading={<FavoritesSkeleton />}>
      <FavoritesPage />
    </VaultGate>
  );
}

function FavoritesPage() {
  const { user } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const { data: allFolders } = useSuspenseQuery(foldersQueryOptions(user.id));
  const { data: allLinks } = useSuspenseQuery(favoriteLinksQueryOptions(user.id));

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["folders", user.id] }),
      queryClient.invalidateQueries({ queryKey: ["links", user.id] }),
    ]);

  const unfavorite = useMutation({
    mutationFn: (work: () => Promise<void>) => work(),
    onSuccess: async () => {
      toast.success("Removed from favorites");
      await refresh();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Something went wrong"),
  });
  const opened = useMutation({ mutationFn: recordLinkOpen, onSuccess: refresh });

  // A favorite sitting inside a folder that's in the trash stays hidden until that folder comes back.
  const folders = sortItems(
    allFolders.filter((folder) => folder.isFavorite && isReachable(allFolders, folder.id)),
    "name",
  );
  const links = sortItems(
    allLinks.filter((link) => isReachable(allFolders, link.folderId)),
    "name",
  );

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
      <h1 className="text-3xl font-semibold text-foreground md:text-4xl">Favorites</h1>
      <p className="mt-1 text-sm text-muted-foreground">The folders and Live Links you want close at hand.</p>

      {folders.length === 0 && links.length === 0 ? (
        <section className="mt-8 rounded-3xl border border-dashed border-border bg-surface px-6 py-14 text-center">
          <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-gradient-primary text-primary-foreground shadow-glow">
            <Star className="size-7" aria-hidden="true" />
          </span>
          <h2 className="mt-5 text-xl font-semibold text-foreground">No favorites yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Open the menu on any folder or Live Link and choose "Add to favorites". It will show up here.
          </p>
          <Button asChild className="mt-6 rounded-full">
            <Link to="/vault">Go to My Vault</Link>
          </Button>
        </section>
      ) : (
        <div className="mt-6 grid gap-8">
          {folders.length > 0 ? (
            <section aria-labelledby="favorite-folders">
              <h2 id="favorite-folders" className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Folders
              </h2>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {folders.map((folder) => (
                  <FolderTile
                    key={folder.id}
                    folder={folder}
                    view="grid"
                    search={{ folder: folder.id }}
                    onToggleFavorite={() => unfavorite.mutate(() => setFolderFavorite(folder.id, false))}
                  />
                ))}
              </ul>
            </section>
          ) : null}
          {links.length > 0 ? (
            <section aria-labelledby="favorite-links">
              <h2 id="favorite-links" className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Live Links
              </h2>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {links.map((link) => (
                  <LinkTile
                    key={link.id}
                    link={link}
                    view="grid"
                    onOpen={() => opened.mutate(link.id)}
                    onToggleFavorite={() => unfavorite.mutate(() => setLinkFavorite(link.id, false))}
                    onCopyUrl={() => void copyUrl(link)}
                  />
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}

function FavoritesSkeleton() {
  return (
    <div className="mx-auto max-w-6xl">
      <Skeleton className="h-10 w-48" />
      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((item) => (
          <Skeleton key={item} className="h-24 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

function FavoritesError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="mx-auto max-w-sm py-16 text-center">
      <h1 className="text-xl font-semibold">Your favorites didn't load</h1>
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
