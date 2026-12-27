import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { LockKeyhole } from "lucide-react";
import { Suspense, useState, type FormEvent, type ReactNode } from "react";

import { FormError, PasswordField } from "@/components/vault/PasswordField";
import { Button } from "@/components/ui/button";
import {
  PASSWORD_HINT,
  newPasswordProblem,
  setVaultPassword,
  unlockVault,
  useVaultUnlocked,
  vaultHasPasswordQueryOptions,
} from "@/lib/vault-lock";

interface VaultGateProps {
  userId: string;
  loading: ReactNode;
  children: ReactNode;
}

/** Shows vault items only after the vault password; the database holds them back until then. */
export function VaultGate({ userId, loading, children }: VaultGateProps) {
  const unlocked = useVaultUnlocked(userId);
  const { data: hasPassword } = useSuspenseQuery(vaultHasPasswordQueryOptions(userId));

  if (unlocked) return <Suspense fallback={loading}>{children}</Suspense>;
  return hasPassword ? <UnlockForm userId={userId} /> : <CreatePasswordForm userId={userId} />;
}

function LockPanel({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <section className="mx-auto mt-6 max-w-md rounded-3xl border border-border bg-card p-6 text-center shadow-panel rise-in sm:p-8 md:mt-14">
      <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-gradient-primary text-primary-foreground shadow-glow">
        <LockKeyhole className="size-7" aria-hidden="true" />
      </span>
      <h1 className="mt-5 text-2xl font-semibold text-foreground">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{text}</p>
      {children}
    </section>
  );
}

function UnlockForm({ userId }: { userId: string }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const unlock = useMutation({
    mutationFn: () => unlockVault(userId, password),
    onSuccess: (result) => {
      if (result.ok) return;
      setPassword("");
      setError(result.error);
    },
    onError: () => setError("Could not reach your vault. Try again."),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    unlock.mutate();
  };

  return (
    <LockPanel title="Your vault is locked" text="Enter your vault password to open it.">
      <form onSubmit={submit} className="mt-6 grid gap-4">
        <PasswordField label="Vault password" value={password} onChange={setPassword} autoComplete="off" autoFocus />
        <FormError message={error} />
        <Button type="submit" className="h-11 rounded-full" disabled={unlock.isPending || password === ""}>
          {unlock.isPending ? "Checking…" : "Unlock"}
        </Button>
      </form>
    </LockPanel>
  );
}

export function CreatePasswordForm({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const [password, setPassword] = useState("");
  const [repeated, setRepeated] = useState("");
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: () => setVaultPassword(userId, password),
    onSuccess: async (result) => {
      if (!result.ok) setError(result.error);
      // Also when it was refused: another device may have set one in the meantime.
      await queryClient.invalidateQueries({ queryKey: vaultHasPasswordQueryOptions(userId).queryKey });
    },
    onError: () => setError("Could not reach your vault. Try again."),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const problem = newPasswordProblem(password, repeated);
    setError(problem);
    if (!problem) create.mutate();
  };

  return (
    <LockPanel
      title="Set your vault password"
      text="You'll enter it each time you open My Vault. Keep it somewhere safe: it can't be reset if you forget it."
    >
      <form onSubmit={submit} className="mt-6 grid gap-4">
        <PasswordField label="New password" value={password} onChange={setPassword} autoComplete="new-password" hint={PASSWORD_HINT} />
        <PasswordField label="Repeat new password" value={repeated} onChange={setRepeated} autoComplete="new-password" />
        <FormError message={error} />
        <Button type="submit" className="h-11 rounded-full" disabled={create.isPending}>
          {create.isPending ? "Saving…" : "Set password"}
        </Button>
      </form>
    </LockPanel>
  );
}
