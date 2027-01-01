import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Outlet, createFileRoute, redirect, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useEffect } from "react";

import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { profileQueryOptions } from "@/lib/profile";
import { keepVaultOpen, watchVaultInactivity } from "@/lib/vault-lock";

// The session lives in the browser, so this gate and everything under it render client-side.
// It only protects the pages: data stays protected by the database's per-user access rules.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { searchText?: string } =>
    typeof search["searchText"] === "string" ? { searchText: search["searchText"].slice(0, 200) } : {},
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/" });
    return { user: data.user };
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(profileQueryOptions(context.user.id)),
  pendingComponent: ShellSkeleton,
  errorComponent: ShellError,
  notFoundComponent: () => <p className="p-8 text-sm text-muted-foreground">This page doesn't exist.</p>,
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const { user } = Route.useRouteContext();
  const { data: profile } = useSuspenseQuery(profileQueryOptions(user.id));
  const queryClient = useQueryClient();

  // Two minutes without interaction locks all vault pages, including after device sleep.
  useEffect(() => {
    const stopWatching = watchVaultInactivity(queryClient);
    const check = () => void keepVaultOpen(queryClient);
    const timer = setInterval(check, 60_000);
    return () => {
      clearInterval(timer);
      stopWatching();
    };
  }, [queryClient]);

  const meta = user.user_metadata as Record<string, unknown>;
  const metaName = typeof meta["full_name"] === "string" ? meta["full_name"] : "";

  return (
    <AppShell userId={user.id} profile={profile} fallbackName={metaName || user.email || "You"} fallbackEmail={user.email ?? ""}>
      <Outlet />
    </AppShell>
  );
}

function ShellSkeleton() {
  return (
    <div className="flex min-h-screen bg-background">
      <div className="hidden w-64 flex-col gap-3 border-r border-sidebar-border bg-sidebar p-5 md:flex">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="mt-6 h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
      </div>
      <div className="flex-1 p-8">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="mt-6 h-64 w-full rounded-2xl" />
      </div>
    </div>
  );
}

function ShellError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-sm text-center">
        <h1 className="text-xl font-semibold">Your vault didn't open</h1>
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
    </div>
  );
}
