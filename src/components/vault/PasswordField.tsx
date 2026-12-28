import { Eye, EyeOff } from "lucide-react";
import { useId, useState } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { HINT_MAX_LENGTH } from "@/lib/vault-lock";

interface PasswordFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "off" | "new-password";
  hint?: string;
  autoFocus?: boolean;
}

export function PasswordField({ label, value, onChange, autoComplete, hint, autoFocus = false }: PasswordFieldProps) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;

  return (
    <div className="grid gap-2 text-left">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          required
          className="h-11 rounded-xl pr-11"
          {...(hint ? { "aria-describedby": `${id}-hint` } : {})}
        />
        <button
          type="button"
          aria-label={visible ? "Hide password" : "Show password"}
          onClick={() => setVisible(!visible)}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-xl text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden"
        >
          <Icon className="size-4" aria-hidden="true" />
        </button>
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

interface HintFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

/** The person's own reminder for their vault password. */
export function HintField({ label, value, onChange }: HintFieldProps) {
  const id = useId();
  return (
    <div className="grid gap-2 text-left">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={HINT_MAX_LENGTH}
        autoComplete="off"
        className="h-11 rounded-xl"
        aria-describedby={`${id}-help`}
      />
      <p id={`${id}-help`} className="text-xs text-muted-foreground">
        A reminder only you understand. It can be seen on the lock screen, so don't write the password itself.
      </p>
    </div>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-left text-sm text-destructive">
      {message}
    </p>
  );
}
