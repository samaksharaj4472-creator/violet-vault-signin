import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { FolderLock, Link2, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";

import { GoogleButton } from "@/components/auth/GoogleButton";
import { LogoMark } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { lovable } from "@/integrations/lovable/index";
import { supabase } from "@/integrations/supabase/client";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Violet Vault — your personal cloud vault" },
      {
        name: "description",
        content: "Keep your files, folders and favourite links in one private, beautifully fast vault.",
      },
      { property: "og:title", content: "Violet Vault — your personal cloud vault" },
      {
        property: "og:description",
        content: "Keep your files, folders and favourite links in one private, beautifully fast vault.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LoginPage,
});

const points = [
  { icon: FolderLock, text: "Files and folders, private to you" },
  { icon: Link2, text: "Live Links that open in one click" },
  { icon: ShieldCheck, text: "Sign in securely with Google" },
];

const SIGN_IN_ERROR = "Google sign-in didn't work. Nothing was changed — please try again.";

function LoginPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Already signed in (or just returned from Google): go straight to the vault.
  useEffect(() => {
    // Google sends people back here with an error in the address when sign-in was cancelled or refused.
    const returned = new URLSearchParams(`${window.location.search}&${window.location.hash.slice(1)}`);
    if (returned.has("error") || returned.has("error_description")) {
      setError(SIGN_IN_ERROR);
      window.history.replaceState(null, "", window.location.pathname);
    }
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) void navigate({ to: "/vault" });
    });
    // The app-wide listener in the root layout refreshes the router; this one only moves on.
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" && session) void navigate({ to: "/vault" });
    });
    return () => data.subscription.unsubscribe();
  }, [navigate]);

  const handleGoogle = async () => {
    setLoading(true);
    setError(null);
    const result = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin });
    if (result.error) {
      setLoading(false);
      setError(SIGN_IN_ERROR);
      return;
    }
    if (result.redirected) return;
    await navigate({ to: "/vault" });
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-12">
      <div className="aurora" aria-hidden="true" />
      <div className="absolute top-4 right-4 z-10">
        <ThemeToggle />
      </div>

      <div className="glass relative z-10 w-full max-w-md rounded-3xl p-8 shadow-glow rise-in sm:p-10">
        <LogoMark className="size-14 rounded-2xl" />
        <h1 className="mt-6 text-4xl font-semibold text-foreground">Violet Vault</h1>
        <p className="mt-3 text-base text-muted-foreground">
          Your personal cloud vault. Files, folders and the links you love, in one calm place.
        </p>

        <ul className="mt-7 space-y-3">
          {points.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-3 text-sm text-foreground">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-secondary-foreground">
                <Icon className="size-4" aria-hidden="true" />
              </span>
              {text}
            </li>
          ))}
        </ul>

        <GoogleButton className="mt-8" loading={loading} onClick={() => void handleGoogle()} />
        {error && (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          >
            {error}
          </p>
        )}
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Your files are private to you. We only use your Google account to sign you in.
        </p>
      </div>
    </main>
  );
}
