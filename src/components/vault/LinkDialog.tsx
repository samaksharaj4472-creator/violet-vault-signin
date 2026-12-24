import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Globe, Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";

import { LINK_ICONS } from "@/components/vault/appearance";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { fetchLinkPreview } from "@/lib/links.functions";
import { hostnameOf, normalizeHttpUrl } from "@/lib/url-safety";
import type { LinkInput, LinkItem } from "@/lib/vault";
import { parseTags } from "@/lib/vault-tree";

interface LinkDialogProps {
  initial: LinkItem | null;
  onClose: () => void;
  onSave: (input: LinkInput) => Promise<boolean>;
}

interface PageDetails {
  url: string;
  title: string | null;
  faviconUrl: string | null;
  imageUrl: string | null;
}

const choice =
  "flex size-9 items-center justify-center rounded-xl border border-border text-muted-foreground transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden aria-checked:border-primary aria-checked:bg-accent aria-checked:text-accent-foreground";

export function LinkDialog({ initial, onClose, onSave }: LinkDialogProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [url, setUrl] = useState(initial?.url ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [tags, setTags] = useState(initial?.tags.join(", ") ?? "");
  const [icon, setIcon] = useState<string | null>(initial?.icon ?? null);
  const [urlError, setUrlError] = useState("");
  const [saving, setSaving] = useState(false);
  // What we last read from the page, kept so the same address isn't fetched twice.
  const [details, setDetails] = useState<PageDetails | null>(
    initial ? { url: initial.url, title: null, faviconUrl: initial.faviconUrl, imageUrl: initial.previewImageUrl } : null,
  );

  const readPage = useServerFn(fetchLinkPreview);
  const preview = useMutation({ mutationFn: (target: string) => readPage({ data: { url: target } }) });

  const loadDetails = async (target: string): Promise<PageDetails | null> => {
    if (details?.url === target) return details;
    try {
      const result = await preview.mutateAsync(target);
      if (!result.ok) return null;
      const { title, description: pageDescription, faviconUrl, imageUrl } = result.preview;
      const next: PageDetails = { url: target, title, faviconUrl, imageUrl };
      setDetails(next);
      if (title) setName((current) => (current.trim() ? current : title));
      if (pageDescription) setDescription((current) => (current.trim() ? current : pageDescription));
      return next;
    } catch {
      return null;
    }
  };

  const handleUrlBlur = () => {
    if (!url.trim()) return;
    const normalized = normalizeHttpUrl(url);
    if (!normalized.ok) {
      setUrlError(normalized.reason);
      return;
    }
    void loadDetails(normalized.url);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const normalized = normalizeHttpUrl(url);
    if (!normalized.ok) {
      setUrlError(normalized.reason);
      return;
    }
    setSaving(true);
    const page = await loadDetails(normalized.url);
    const ok = await onSave({
      name: (name.trim() || page?.title || hostnameOf(normalized.url)).slice(0, 200),
      url: normalized.url,
      description: description.trim().slice(0, 1000),
      tags: parseTags(tags),
      icon,
      faviconUrl: page?.faviconUrl ?? null,
      previewImageUrl: page?.imageUrl ?? null,
    });
    setSaving(false);
    if (ok) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl sm:max-w-lg">
        <form onSubmit={(event) => void submit(event)} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{initial ? "Edit Live Link" : "New Live Link"}</DialogTitle>
            <DialogDescription>A website saved like a file. One click opens it in a new tab.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="link-url">Web address</Label>
            <div className="relative">
              <Input
                id="link-url"
                value={url}
                inputMode="url"
                autoFocus={!initial}
                placeholder="https://example.com"
                maxLength={2048}
                aria-invalid={urlError ? true : undefined}
                aria-describedby="link-url-help"
                onChange={(event) => {
                  setUrl(event.target.value);
                  setUrlError("");
                }}
                onBlur={handleUrlBlur}
              />
              {preview.isPending ? (
                <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden="true" />
              ) : null}
            </div>
            <p id="link-url-help" className={urlError ? "text-sm text-destructive" : "text-xs text-muted-foreground"}>
              {urlError || (preview.isPending ? "Reading the page…" : "The name, icon and description fill in from the page.")}
            </p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="link-name">Name</Label>
            <Input id="link-name" value={name} maxLength={200} onChange={(event) => setName(event.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="link-description">Description</Label>
            <Textarea
              id="link-description"
              value={description}
              rows={3}
              maxLength={1000}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="link-tags">Tags</Label>
            <Input
              id="link-tags"
              value={tags}
              placeholder="work, reading"
              onChange={(event) => setTags(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">Separate tags with commas.</p>
          </div>
          <div className="grid gap-2">
            <span className="text-sm font-medium">Icon</span>
            <div role="radiogroup" aria-label="Icon" className="flex flex-wrap gap-2">
              <button
                type="button"
                role="radio"
                aria-checked={icon === null}
                aria-label="Site icon"
                title="Use the site's own icon"
                onClick={() => setIcon(null)}
                className={choice}
              >
                <Globe className="size-4" aria-hidden="true" />
              </button>
              {Object.entries(LINK_ICONS).map(([value, Icon]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={icon === value}
                  aria-label={value}
                  onClick={() => setIcon(value)}
                  className={choice}
                >
                  <Icon className="size-4" aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" className="rounded-full" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="rounded-full" disabled={saving}>
              {saving ? "Saving…" : initial ? "Save" : "Save link"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
