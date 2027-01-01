import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { FolderLock, KeyRound, LogOut, MonitorSmartphone, Settings, Star, Trash2 } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";

import { Logo, LogoMark } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { QuickSearch } from "@/components/vault/QuickSearch";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { signOut } from "@/lib/auth-actions";
import type { Profile } from "@/lib/profile";

const sections: { to: "/vault" | "/favorites" | "/trash" | "/settings"; label: string; icon: LucideIcon }[] = [
  { to: "/vault", label: "My Vault", icon: FolderLock },
  { to: "/favorites", label: "Favorites", icon: Star },
  { to: "/trash", label: "Trash", icon: Trash2 },
  { to: "/settings", label: "Settings", icon: Settings },
];

// The phone bar has room for four, so there "Change password" sits in the profile menu instead.
const sideSections = [...sections, { to: "/change-password" as const, label: "Change password", icon: KeyRound }];

const navLink =
  "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground data-[status=active]:bg-sidebar-accent data-[status=active]:text-sidebar-accent-foreground";

interface AppShellProps {
  userId: string;
  profile: Profile | null;
  fallbackName: string;
  fallbackEmail: string;
  children: ReactNode;
}

export function AppShell({ userId, profile, fallbackName, fallbackEmail, children }: AppShellProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const name = profile?.displayName || fallbackName;
  const email = profile?.email || fallbackEmail;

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
    <div className="flex min-h-screen bg-background">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar px-4 py-5 md:flex">
        <Link to="/vault" className="rounded-lg px-1 focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden">
          <Logo />
        </Link>
        <nav aria-label="Main" className="mt-8 flex flex-1 flex-col gap-1">
          {sideSections.map(({ to, label, icon: Icon }) => (
            <Link key={to} to={to} className={navLink}>
              <Icon className="size-[18px]" aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>
        <div className="flex justify-start">
          <ThemeToggle />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="glass sticky top-0 z-20 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-x-0 border-t-0 px-4 py-3 md:px-8">
          <Link to="/vault" className="flex min-w-0 items-center gap-2.5 md:hidden">
            <LogoMark />
            <span className="truncate font-display text-base font-semibold">Violet Vault</span>
          </Link>
          <div className="hidden md:block" aria-hidden="true" />
          <div className="flex shrink-0 items-center gap-1.5">
            <QuickSearch userId={userId} />
            <div className="md:hidden">
              <ThemeToggle />
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label="Open profile menu"
                className="rounded-full focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden"
              >
                <Avatar className="size-9 border border-border">
                  {profile?.avatarUrl ? <AvatarImage src={profile.avatarUrl} alt="" referrerPolicy="no-referrer" /> : null}
                  <AvatarFallback className="bg-secondary text-sm font-semibold text-secondary-foreground">
                    {name.slice(0, 1).toUpperCase() || "V"}
                  </AvatarFallback>
                </Avatar>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60 rounded-xl">
                <DropdownMenuLabel className="flex flex-col">
                  <span className="truncate text-sm font-semibold">{name}</span>
                  <span className="truncate text-xs font-normal text-muted-foreground">{email}</span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link to="/settings">
                    <Settings className="size-4" aria-hidden="true" />
                    Settings
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className="md:hidden">
                  <Link to="/change-password">
                    <KeyRound className="size-4" aria-hidden="true" />
                    Change password
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void handleSignOut("local")}>
                  <LogOut className="size-4" aria-hidden="true" />
                  Log out
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void handleSignOut("global")}>
                  <MonitorSmartphone className="size-4" aria-hidden="true" />
                  Log out of all devices
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="flex-1 px-4 pt-6 pb-24 md:px-8 md:pb-10">{children}</main>

        <nav
          aria-label="Main"
          className="glass fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-x-0 border-b-0 px-2 py-2 md:hidden"
        >
          {sections.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className="flex min-w-0 flex-col items-center gap-1 rounded-xl py-1.5 text-xs font-medium text-muted-foreground data-[status=active]:text-primary"
            >
              <Icon className="size-5" aria-hidden="true" />
              <span className="max-w-full truncate">{label}</span>
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
