import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { LogOut, Monitor, MonitorSmartphone, Moon, Sun } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/auth-actions";
import { profileQueryOptions } from "@/lib/profile";
import { useTheme, type ThemeChoice } from "@/lib/theme";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Violet Vault" },
      { name: "description", content: "Appearance and account settings for your vault." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Settings — Violet Vault" },
      { property: "og:description", content: "Appearance and account settings for your vault." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SettingsPage,
});

const themes: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: "system", label: "System", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
];

function SettingsPage() {
  const { user } = Route.useRouteContext();
  const { data: profile } = useSuspenseQuery(profileQueryOptions(user.id));
  const { choice, setChoice } = useTheme();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const handleSignOut = async (scope: "local" | "global") => {
    const { ok } = await signOut(scope, queryClient);
    if (!ok) {
      toast.error("Could not sign you out. Please try again.");
      return;
    }
    toast.success(scope === "global" ? "Signed out of all devices" : "Signed out");
    await navigate({ to: "/", replace: true });
  };

  return (
    <div className="mx-auto max-w-2xl rise-in">
      <h1 className="text-3xl font-semibold text-foreground">Settings</h1>

      <section className="mt-8 rounded-2xl border border-border bg-card p-6 shadow-panel">
        <h2 className="text-base font-semibold text-foreground">Appearance</h2>
        <p className="mt-1 text-sm text-muted-foreground">Follows your device unless you pick one.</p>
        <div role="radiogroup" aria-label="Theme" className="mt-4 grid grid-cols-3 gap-2">
          {themes.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={choice === value}
              onClick={() => setChoice(value)}
              className={cn(
                "flex flex-col items-center gap-2 rounded-xl border border-border px-3 py-4 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden",
                choice === value && "border-primary bg-accent text-accent-foreground",
              )}
            >
              <Icon className="size-5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-border bg-card p-6 shadow-panel">
        <h2 className="text-base font-semibold text-foreground">Account</h2>
        <dl className="mt-4 grid gap-3 text-sm">
          <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3">
            <dt className="text-muted-foreground">Name</dt>
            <dd className="truncate font-medium text-foreground">{profile?.displayName || "—"}</dd>
          </div>
          <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3">
            <dt className="text-muted-foreground">Email</dt>
            <dd className="truncate font-medium text-foreground">{profile?.email || user.email || "—"}</dd>
          </div>
        </dl>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button variant="outline" className="rounded-full" onClick={() => void handleSignOut("local")}>
            <LogOut className="size-4" aria-hidden="true" />
            Log out
          </Button>
          <Button variant="outline" className="rounded-full" onClick={() => void handleSignOut("global")}>
            <MonitorSmartphone className="size-4" aria-hidden="true" />
            Log out of all devices
          </Button>
        </div>
      </section>
    </div>
  );
}
