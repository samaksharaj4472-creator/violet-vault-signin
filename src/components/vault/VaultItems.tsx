import { Link } from "@tanstack/react-router";
import { Copy, FolderInput, Globe, Link2, MoreVertical, Pencil, Star, StarOff, Trash2, Wifi } from "lucide-react";
import { useState, type ReactNode } from "react";

import { LINK_ICONS, folderColorVar, folderIcon } from "@/components/vault/appearance";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatRelative } from "@/lib/format";
import { hostnameOf, isHttpUrl } from "@/lib/url-safety";
import type { Folder, LinkItem } from "@/lib/vault";
import type { VaultSearch } from "@/lib/vault-tree";
import { cn } from "@/lib/utils";

export type VaultView = "grid" | "list";

const shell =
  "group relative rounded-2xl border border-border bg-card shadow-panel transition-all hover:-translate-y-0.5 hover:border-primary/40 motion-reduce:transition-none motion-reduce:hover:translate-y-0";
const target = "rounded-2xl focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden";
const gridTarget = "flex h-full flex-col gap-3 p-4 pr-11";
const listTarget = "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 py-3 pr-12 pl-4";

function ItemMenu({ name, children }: { name: string; children: ReactNode }) {
  // The menu sits beside the link, never inside it, so using it can't open the item.
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Actions for ${name}`}
        className="absolute top-2.5 right-2 flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden"
      >
        <MoreVertical className="size-4" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52 rounded-xl">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ItemName({ name, favorite }: { name: string; favorite: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className="truncate text-sm font-semibold text-foreground">{name}</span>
      {favorite ? (
        <>
          <Star className="size-3.5 shrink-0 fill-current text-primary" aria-hidden="true" />
          <span className="sr-only">(favorite)</span>
        </>
      ) : null}
    </span>
  );
}

function FavoriteMenuItem({ favorite, onToggle }: { favorite: boolean; onToggle: () => void }) {
  const Icon = favorite ? StarOff : Star;
  return (
    <DropdownMenuItem onSelect={onToggle}>
      <Icon className="size-4" aria-hidden="true" />
      {favorite ? "Remove from favorites" : "Add to favorites"}
    </DropdownMenuItem>
  );
}

// Actions left out by a page (Favorites shows fewer) don't appear in the menu.
interface FolderTileProps {
  folder: Folder;
  view: VaultView;
  search: VaultSearch;
  onToggleFavorite: () => void;
  onEdit?: () => void;
  onMove?: () => void;
  onCopy?: () => void;
  onDelete?: () => void;
}

export function FolderTile({ folder, view, search, onToggleFavorite, onEdit, onMove, onCopy, onDelete }: FolderTileProps) {
  const Icon = folderIcon(folder.icon);
  const color = folderColorVar(folder.color);
  return (
    <li className={shell}>
      <Link to="/vault" search={search} className={cn(target, view === "grid" ? gridTarget : listTarget)}>
        <span
          className="flex size-11 shrink-0 items-center justify-center rounded-xl"
          style={{ color, backgroundColor: `color-mix(in oklab, ${color} 14%, transparent)` }}
        >
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <span className="min-w-0">
          <ItemName name={folder.name} favorite={folder.isFavorite} />
          <span className="block truncate text-xs text-muted-foreground">Folder · changed {formatRelative(folder.updatedAt)}</span>
        </span>
      </Link>
      <ItemMenu name={folder.name}>
        <FavoriteMenuItem favorite={folder.isFavorite} onToggle={onToggleFavorite} />
        {onEdit ? (
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil className="size-4" aria-hidden="true" />
            Edit
          </DropdownMenuItem>
        ) : null}
        {onMove ? (
          <DropdownMenuItem onSelect={onMove}>
            <FolderInput className="size-4" aria-hidden="true" />
            Move
          </DropdownMenuItem>
        ) : null}
        {onCopy ? (
          <DropdownMenuItem onSelect={onCopy}>
            <Copy className="size-4" aria-hidden="true" />
            Make a copy
          </DropdownMenuItem>
        ) : null}
        {onDelete ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onDelete} className="text-destructive focus:text-destructive">
              <Trash2 className="size-4" aria-hidden="true" />
              Delete
            </DropdownMenuItem>
          </>
        ) : null}
      </ItemMenu>
    </li>
  );
}

function LinkIcon({ link }: { link: LinkItem }) {
  const [broken, setBroken] = useState(false);
  const Chosen = link.icon ? LINK_ICONS[link.icon] : undefined;
  return (
    <span className="relative flex size-11 shrink-0 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
      {Chosen ? (
        <Chosen className="size-5" aria-hidden="true" />
      ) : isHttpUrl(link.faviconUrl) && !broken ? (
        <img
          src={link.faviconUrl}
          alt=""
          width={24}
          height={24}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="size-6 rounded-md object-contain"
          onError={() => setBroken(true)}
        />
      ) : (
        <Globe className="size-5" aria-hidden="true" />
      )}
      <span
        title="Live Link"
        className="absolute -right-1.5 -bottom-1.5 flex size-5 items-center justify-center rounded-full border-2 border-card bg-primary text-primary-foreground"
      >
        <Link2 className="size-2.5" aria-hidden="true" />
      </span>
    </span>
  );
}

interface LinkTileProps {
  link: LinkItem;
  view: VaultView;
  onOpen: () => void;
  onToggleFavorite: () => void;
  onCopyUrl: () => void;
  onEdit?: () => void;
  onMove?: () => void;
  onCheck?: () => void;
  onDelete?: () => void;
}

export function LinkTile({ link, view, onOpen, onToggleFavorite, onEdit, onCopyUrl, onMove, onCheck, onDelete }: LinkTileProps) {
  const opened =
    link.openCount > 0 && link.lastOpenedAt
      ? `Opened ${link.openCount} ${link.openCount === 1 ? "time" : "times"} · last ${formatRelative(link.lastOpenedAt)}`
      : "Never opened";
  const body = (
    <>
      <LinkIcon link={link} />
      <span className="min-w-0">
        <ItemName name={link.name} favorite={link.isFavorite} />
        <span className="block truncate text-xs text-muted-foreground">{hostnameOf(link.url)}</span>
        {view === "grid" && link.description ? (
          <span className="mt-1.5 line-clamp-2 text-xs text-muted-foreground">{link.description}</span>
        ) : null}
        <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
          <span>{opened}</span>
          {link.lastCheckOk === false ? <span className="font-semibold text-destructive">Not responding</span> : null}
          {link.lastCheckOk === true ? <span className="font-semibold text-primary">Working</span> : null}
        </span>
        {link.tags.length > 0 ? (
          <span className="mt-2 flex flex-wrap gap-1">
            {link.tags.slice(0, 4).map((tag) => (
              <span key={tag} className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground">
                #{tag}
              </span>
            ))}
          </span>
        ) : null}
      </span>
    </>
  );
  const layout = cn(target, view === "grid" ? gridTarget : listTarget);

  return (
    <li className={shell}>
      {isHttpUrl(link.url) ? (
        <a href={link.url} target="_blank" rel="noopener noreferrer" className={layout} onClick={onOpen} onAuxClick={onOpen}>
          {body}
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      ) : (
        <div className={layout}>{body}</div>
      )}
      <ItemMenu name={link.name}>
        <FavoriteMenuItem favorite={link.isFavorite} onToggle={onToggleFavorite} />
        {onEdit ? (
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil className="size-4" aria-hidden="true" />
            Edit
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onSelect={onCopyUrl}>
          <Copy className="size-4" aria-hidden="true" />
          Copy URL
        </DropdownMenuItem>
        {onMove ? (
          <DropdownMenuItem onSelect={onMove}>
            <FolderInput className="size-4" aria-hidden="true" />
            Move
          </DropdownMenuItem>
        ) : null}
        {onCheck ? (
          <DropdownMenuItem onSelect={onCheck}>
            <Wifi className="size-4" aria-hidden="true" />
            Check if link works
          </DropdownMenuItem>
        ) : null}
        {onDelete ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onDelete} className="text-destructive focus:text-destructive">
              <Trash2 className="size-4" aria-hidden="true" />
              Delete
            </DropdownMenuItem>
          </>
        ) : null}
      </ItemMenu>
    </li>
  );
}
