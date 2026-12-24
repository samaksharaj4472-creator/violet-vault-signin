import { useState, type FormEvent } from "react";

import { FOLDER_COLORS, FOLDER_ICONS, folderColorVar } from "@/components/vault/appearance";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Folder, FolderInput } from "@/lib/vault";
import { cn } from "@/lib/utils";

interface FolderDialogProps {
  initial: Folder | null;
  onClose: () => void;
  onSave: (input: FolderInput) => Promise<boolean>;
}

const choice =
  "flex size-9 items-center justify-center rounded-xl border border-border transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden aria-checked:border-primary aria-checked:bg-accent";

export function FolderDialog({ initial, onClose, onSave }: FolderDialogProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [color, setColor] = useState(initial?.color ?? "violet");
  const [icon, setIcon] = useState(initial?.icon ?? "folder");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Give the folder a name.");
      return;
    }
    setSaving(true);
    const ok = await onSave({ name: trimmed, color, icon });
    setSaving(false);
    if (ok) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="rounded-2xl sm:max-w-md">
        <form onSubmit={(event) => void submit(event)} className="grid gap-5">
          <DialogHeader>
            <DialogTitle>{initial ? "Edit folder" : "New folder"}</DialogTitle>
            <DialogDescription>Pick a name, a colour and an icon.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="folder-name">Name</Label>
            <Input
              id="folder-name"
              value={name}
              maxLength={120}
              autoFocus
              aria-invalid={error ? true : undefined}
              onChange={(event) => {
                setName(event.target.value);
                setError("");
              }}
            />
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
          </div>
          <div className="grid gap-2">
            <span className="text-sm font-medium">Colour</span>
            <div role="radiogroup" aria-label="Colour" className="flex flex-wrap gap-2">
              {FOLDER_COLORS.map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={color === value}
                  aria-label={value}
                  onClick={() => setColor(value)}
                  className={choice}
                >
                  <span className="size-4 rounded-full" style={{ backgroundColor: folderColorVar(value) }} />
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-2">
            <span className="text-sm font-medium">Icon</span>
            <div role="radiogroup" aria-label="Icon" className="flex flex-wrap gap-2">
              {Object.entries(FOLDER_ICONS).map(([value, Icon]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={icon === value}
                  aria-label={value}
                  onClick={() => setIcon(value)}
                  className={cn(choice)}
                >
                  <Icon className="size-4" style={{ color: folderColorVar(color) }} aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" className="rounded-full" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="rounded-full" disabled={saving}>
              {saving ? "Saving…" : initial ? "Save" : "Create folder"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
