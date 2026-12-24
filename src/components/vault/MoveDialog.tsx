import { FolderLock } from "lucide-react";
import { useState } from "react";

import { folderColorVar, folderIcon } from "@/components/vault/appearance";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Folder } from "@/lib/vault";
import { flattenTree } from "@/lib/vault-tree";

interface MoveDialogProps {
  itemName: string;
  folders: Folder[];
  /** Folders that can't be picked: the folder being moved and everything inside it. */
  exclude: Set<string>;
  currentParentId: string | null;
  onClose: () => void;
  onMove: (targetId: string | null) => Promise<boolean>;
}

const row =
  "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden aria-checked:bg-accent aria-checked:font-medium aria-checked:text-accent-foreground";

export function MoveDialog({ itemName, folders, exclude, currentParentId, onClose, onMove }: MoveDialogProps) {
  const [target, setTarget] = useState<string | null>(currentParentId);
  const [saving, setSaving] = useState(false);
  const options = flattenTree(folders, exclude);

  const submit = async () => {
    setSaving(true);
    const ok = await onMove(target);
    setSaving(false);
    if (ok) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="rounded-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Move "{itemName}"</DialogTitle>
          <DialogDescription>Choose where it should go.</DialogDescription>
        </DialogHeader>
        <div role="radiogroup" aria-label="Destination" className="max-h-72 overflow-y-auto rounded-xl border border-border p-1.5">
          <button type="button" role="radio" aria-checked={target === null} onClick={() => setTarget(null)} className={row}>
            <FolderLock className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">My Vault</span>
          </button>
          {options.map(({ folder, depth }) => {
            const Icon = folderIcon(folder.icon);
            return (
              <button
                key={folder.id}
                type="button"
                role="radio"
                aria-checked={target === folder.id}
                onClick={() => setTarget(folder.id)}
                className={row}
                style={{ paddingLeft: `${0.75 + Math.min(depth + 1, 8) * 1.1}rem` }}
              >
                <Icon className="size-4 shrink-0" style={{ color: folderColorVar(folder.color) }} aria-hidden="true" />
                <span className="truncate">{folder.name}</span>
              </button>
            );
          })}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" className="rounded-full" onClick={onClose}>
            Cancel
          </Button>
          <Button className="rounded-full" disabled={saving || target === currentParentId} onClick={() => void submit()}>
            {saving ? "Moving…" : "Move here"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
