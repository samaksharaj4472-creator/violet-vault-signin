import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { FormError, HintField, PasswordField } from "@/components/vault/PasswordField";
import { CreatePasswordForm } from "@/components/vault/VaultGate";
import { Button } from "@/components/ui/button";
import {
  PASSWORD_RULE,
  changeVaultPassword,
  hintProblem,
  newPasswordProblem,
  saveVaultHint,
  vaultHasPasswordQueryOptions,
  vaultHintQueryOptions,
} from "@/lib/vault-lock";

export const Route = createFileRoute("/_authenticated/change-password")({
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(vaultHasPasswordQueryOptions(context.user.id)),
      context.queryClient.ensureQueryData(vaultHintQueryOptions(context.user.id)),
    ]),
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
  const { data: hint } = useSuspenseQuery(vaultHintQueryOptions(user.id));
  if (!hasPassword) return <CreatePasswordForm userId={user.id} />;
  return (
    <div className="mx-auto max-w-2xl rise-in">
      <ChangePasswordForm userId={user.id} />
      <HintForm key={hint ?? ""} userId={user.id} savedHint={hint ?? ""} />
    </div>
  );
}

function ChangePasswordForm({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const [oldPassword, setOldPassword] = useState("");
  const [password, setPassword] = useState("");
  const [repeated, setRepeated] = useState("");
  const [hint, setHint] = useState("");
  const [error, setError] = useState<string | null>(null);

  const change = useMutation({
    mutationFn: () => changeVaultPassword(oldPassword, password, hint, queryClient),
    onSuccess: async (result) => {
      setOldPassword("");
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setPassword("");
      setRepeated("");
      setHint("");
      toast.success("Vault password changed");
      await queryClient.invalidateQueries({ queryKey: vaultHintQueryOptions(userId).queryKey });
    },
    onError: () => setError("Could not change the password. Try again."),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const problem = newPasswordProblem(password, repeated) ?? hintProblem(hint, password);
    setError(problem);
    if (!problem) change.mutate();
  };

  return (
    <section>
      <h1 className="text-3xl font-semibold text-foreground">Change password</h1>
      <p className="mt-1 text-sm text-muted-foreground">This is the password that opens your vault.</p>
      <form onSubmit={submit} className="mt-8 grid gap-5 rounded-2xl border border-border bg-card p-6 shadow-panel">
        <PasswordField label="Old password" value={oldPassword} onChange={setOldPassword} autoComplete="off" />
        <PasswordField label="New password" value={password} onChange={setPassword} autoComplete="new-password" hint={PASSWORD_RULE} />
        <PasswordField label="Repeat new password" value={repeated} onChange={setRepeated} autoComplete="new-password" />
        <HintField label="Hint for the new password (optional)" value={hint} onChange={setHint} />
        <FormError message={error} />
        <Button type="submit" className="justify-self-start rounded-full" disabled={change.isPending}>
          {change.isPending ? "Saving…" : "Change password"}
        </Button>
      </form>
    </section>
  );
}

function HintForm({ userId, savedHint }: { userId: string; savedHint: string }) {
  const queryClient = useQueryClient();
  const [hint, setHint] = useState(savedHint);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () => saveVaultHint(password, hint),
    onSuccess: async (result) => {
      setPassword("");
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(hint.trim() ? "Password hint saved" : "Password hint removed");
      await queryClient.invalidateQueries({ queryKey: vaultHintQueryOptions(userId).queryKey });
    },
    onError: () => setError("Could not save the hint. Try again."),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const problem = hintProblem(hint, password);
    setError(problem);
    if (!problem) save.mutate();
  };

  return (
    <section aria-labelledby="hint-title" className="mt-10">
      <h2 id="hint-title" className="text-xl font-semibold text-foreground">
        Password hint
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {savedHint ? "Change your hint, or clear it to remove it." : "You don't have a hint yet. Add one to help you remember."}
      </p>
      <form onSubmit={submit} className="mt-4 grid gap-5 rounded-2xl border border-border bg-card p-6 shadow-panel">
        <HintField label="Your hint" value={hint} onChange={setHint} />
        <PasswordField label="Current vault password" value={password} onChange={setPassword} autoComplete="off" />
        <FormError message={error} />
        <Button type="submit" className="justify-self-start rounded-full" disabled={save.isPending || hint.trim() === savedHint}>
          {save.isPending ? "Saving…" : "Save hint"}
        </Button>
      </form>
    </section>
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
