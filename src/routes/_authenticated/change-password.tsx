import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { FormError, PasswordField } from "@/components/vault/PasswordField";
import { CreatePasswordForm } from "@/components/vault/VaultGate";
import { Button } from "@/components/ui/button";
import { PASSWORD_HINT, changeVaultPassword, newPasswordProblem, vaultHasPasswordQueryOptions } from "@/lib/vault-lock";

export const Route = createFileRoute("/_authenticated/change-password")({
  loader: ({ context }) => context.queryClient.ensureQueryData(vaultHasPasswordQueryOptions(context.user.id)),
  head: () => ({
    meta: [
      { title: "Change password — Violet Vault" },
      { name: "description", content: "Change the password that opens your vault." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Change password — Violet Vault" },
      { property: "og:description", content: "Change the password that opens your vault." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  errorComponent: ChangePasswordError,
  notFoundComponent: () => <p className="text-sm text-muted-foreground">This page doesn't exist.</p>,
  component: ChangePasswordPage,
});

function ChangePasswordPage() {
  const { user } = Route.useRouteContext();
  const { data: hasPassword } = useSuspenseQuery(vaultHasPasswordQueryOptions(user.id));
  return hasPassword ? <ChangePasswordForm /> : <CreatePasswordForm userId={user.id} />;
}

function ChangePasswordForm() {
  const queryClient = useQueryClient();
  const [oldPassword, setOldPassword] = useState("");
  const [password, setPassword] = useState("");
  const [repeated, setRepeated] = useState("");
  const [error, setError] = useState<string | null>(null);

  const change = useMutation({
    mutationFn: () => changeVaultPassword(oldPassword, password, queryClient),
    onSuccess: (result) => {
      setOldPassword("");
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setPassword("");
      setRepeated("");
      toast.success("Vault password changed");
    },
    onError: () => setError("Could not change the password. Try again."),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const problem = newPasswordProblem(password, repeated);
    setError(problem);
    if (!problem) change.mutate();
  };

  return (
    <div className="mx-auto max-w-2xl rise-in">
      <h1 className="text-3xl font-semibold text-foreground">Change password</h1>
      <p className="mt-1 text-sm text-muted-foreground">This is the password that opens your vault.</p>
      <form onSubmit={submit} className="mt-8 grid gap-5 rounded-2xl border border-border bg-card p-6 shadow-panel">
        <PasswordField label="Old password" value={oldPassword} onChange={setOldPassword} autoComplete="off" />
        <PasswordField label="New password" value={password} onChange={setPassword} autoComplete="new-password" hint={PASSWORD_HINT} />
        <PasswordField label="Repeat new password" value={repeated} onChange={setRepeated} autoComplete="new-password" />
        <FormError message={error} />
        <Button type="submit" className="justify-self-start rounded-full" disabled={change.isPending}>
          {change.isPending ? "Saving…" : "Change password"}
        </Button>
      </form>
    </div>
  );
}

function ChangePasswordError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="mx-auto max-w-sm py-16 text-center">
      <h1 className="text-xl font-semibold">This page didn't load</h1>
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
