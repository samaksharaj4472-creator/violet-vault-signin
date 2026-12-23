import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { FolderPlus, Link2, ShieldCheck, UploadCloud } from "lucide-react";

import { profileQueryOptions } from "@/lib/profile";

export const Route = createFileRoute("/_authenticated/vault")({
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
  component: VaultPage,
});

const next = [
  { icon: FolderPlus, title: "Folders", text: "Nested folders with colors and icons." },
  { icon: Link2, title: "Live Links", text: "Save a website as a file that opens in one click." },
  { icon: UploadCloud, title: "Uploads", text: "Drag in files and whole folders, then preview them." },
];

function VaultPage() {
  const { user } = Route.useRouteContext();
  const { data: profile } = useSuspenseQuery(profileQueryOptions(user.id));
  const firstName = (profile?.displayName ?? "").split(" ")[0] ?? "";

  return (
    <div className="mx-auto max-w-5xl rise-in">
      <p className="text-sm font-medium text-primary">My Vault</p>
      <h1 className="mt-1 text-3xl font-semibold text-foreground md:text-4xl">
        {firstName ? `Welcome, ${firstName}` : "Welcome"}
      </h1>

      <section className="mt-8 rounded-3xl border border-dashed border-border bg-surface px-6 py-14 text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-gradient-primary text-primary-foreground shadow-glow">
          <ShieldCheck className="size-7" aria-hidden="true" />
        </span>
        <h2 className="mt-5 text-xl font-semibold text-foreground">Your vault is ready and empty</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
          You're signed in and your private space is set up. Folders and Live Links arrive in the next phase.
        </p>
      </section>

      <ul className="mt-6 grid gap-4 sm:grid-cols-3">
        {next.map(({ icon: Icon, title, text }) => (
          <li key={title} className="rounded-2xl border border-border bg-card p-5 shadow-panel">
            <Icon className="size-5 text-primary" aria-hidden="true" />
            <h3 className="mt-3 text-sm font-semibold text-foreground">{title}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{text}</p>
            <p className="mt-3 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Coming soon</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
