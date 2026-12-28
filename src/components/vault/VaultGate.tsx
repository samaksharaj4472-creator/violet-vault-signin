import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Lightbulb, LockKeyhole } from "lucide-react";
import { Suspense, useState, type FormEvent, type ReactNode } from "react";

import { FormError, HintField, PasswordField } from "@/components/vault/PasswordField";
import { Button } from "@/components/ui/button";
import {
  PASSWORD_RULE,
  hintProblem,
  newPasswordProblem,
  setVaultPassword,
  unlockVault,
  useVaultUnlocked,
  vaultHasPasswordQueryOptions,
  vaultHintQueryOptions,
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
        <PasswordHint userId={userId} />
        <FormError message={error} />
        <Button type="submit" className="h-11 rounded-full" disabled={unlock.isPending || password === ""}>
          {unlock.isPending ? "Checking…" : "Unlock"}
        </Button>
      </form>
    </LockPanel>
  );
}

/** Hidden until asked for, so it isn't on screen each time the vault is opened near other people. */
function PasswordHint({ userId }: { userId: string }) {
  const { data: hint } = useQuery(vaultHintQueryOptions(userId));
  const [shown, setShown] = useState(false);
  if (!hint) return null;

  return (
    <div className="grid gap-2 text-left">
      <button
        type="button"
        aria-expanded={shown}
        onClick={() => setShown(!shown)}
        className="flex items-center gap-1.5 justify-self-start rounded-md text-sm font-medium text-primary hover:underline focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden"
      >
        <Lightbulb className="size-4" aria-hidden="true" />
        {shown ? "Hide hint" : "Show hint"}
      </button>
      {shown ? (
        <p className="rounded-xl bg-accent px-4 py-3 text-sm wrap-anywhere text-accent-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

export function CreatePasswordForm({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const [password, setPassword] = useState("");
  const [repeated, setRepeated] = useState("");
  const [hint, setHint] = useState("");
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: () => setVaultPassword(userId, password, hint),
    onSuccess: async (result) => {
      if (!result.ok) setError(result.error);
      // Also when it was refused: another device may have set one in the meantime.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: vaultHasPasswordQueryOptions(userId).queryKey }),
        queryClient.invalidateQueries({ queryKey: vaultHintQueryOptions(userId).queryKey }),
      ]);
    },
    onError: () => setError("Could not reach your vault. Try again."),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const problem = newPasswordProblem(password, repeated) ?? hintProblem(hint, password);
    setError(problem);
    if (!problem) create.mutate();
  };

  return (
    <LockPanel
      title="Set your vault password"
      text="You'll enter it each time you open My Vault. Keep it somewhere safe: it can't be reset if you forget it."
    >
      <form onSubmit={submit} className="mt-6 grid gap-4">
        <PasswordField label="New password" value={password} onChange={setPassword} autoComplete="new-password" hint={PASSWORD_RULE} />
        <PasswordField label="Repeat new password" value={repeated} onChange={setRepeated} autoComplete="new-password" />
        <HintField label="Password hint (optional)" value={hint} onChange={setHint} />
        <FormError message={error} />
        <Button type="submit" className="h-11 rounded-full" disabled={create.isPending}>
          {create.isPending ? "Saving…" : "Set password"}
        </Button>
      </form>
    </LockPanel>
  );
}
