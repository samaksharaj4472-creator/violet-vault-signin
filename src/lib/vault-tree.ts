// Pure helpers for the folder tree; no data access here.

export interface TreeFolder {
  id: string;
  parentId: string | null;
  name: string;
}

/** The path from the top of the vault down to a folder, or null when it can't be reached. */
export function breadcrumbsFor<T extends TreeFolder>(folders: T[], folderId: string): T[] | null {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const trail: T[] = [];
  let current: string | null = folderId;
  while (current !== null) {
    const folder = byId.get(current);
    if (!folder || trail.length > 200) return null;
    trail.unshift(folder);
    current = folder.parentId;
  }
  return trail;
}

/** A folder plus every folder nested inside it: the places it can't be moved to. */
export function selfAndDescendantIds(folders: TreeFolder[], folderId: string): Set<string> {
  const children = new Map<string, string[]>();
  for (const folder of folders) {
    if (folder.parentId === null) continue;
    const list = children.get(folder.parentId) ?? [];
    list.push(folder.id);
    children.set(folder.parentId, list);
  }
  const found = new Set<string>([folderId]);
  const queue = [folderId];
  while (queue.length > 0) {
    const next = queue.pop();
    if (next === undefined) break;
    for (const child of children.get(next) ?? []) {
      if (!found.has(child)) {
        found.add(child);
        queue.push(child);
      }
    }
  }
  return found;
}

export interface FlatFolder<T> {
  folder: T;
  depth: number;
}

/** Folders in display order (parents before children, A to Z), skipping excluded branches. */
export function flattenTree<T extends TreeFolder>(folders: T[], exclude: Set<string> = new Set()): FlatFolder<T>[] {
  const byParent = new Map<string | null, T[]>();
  for (const folder of folders) {
    const list = byParent.get(folder.parentId) ?? [];
    list.push(folder);
    byParent.set(folder.parentId, list);
  }
  const out: FlatFolder<T>[] = [];
  const visit = (parentId: string | null, depth: number) => {
    const list = [...(byParent.get(parentId) ?? [])].sort((a, b) => a.name.localeCompare(b.name));
    for (const folder of list) {
      if (exclude.has(folder.id) || depth > 200) continue;
      out.push({ folder, depth });
      visit(folder.id, depth + 1);
    }
  };
  visit(null, 0);
  return out;
}

export type VaultSort = "name" | "modified" | "newest";

export function sortItems<T extends { name: string; updatedAt: string; createdAt: string }>(items: T[], sort: VaultSort): T[] {
  const sorted = [...items];
  if (sort === "modified") sorted.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  else if (sort === "newest") sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  else sorted.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }));
  return sorted;
}

export interface VaultSearch {
  folder?: string;
  view?: "list";
  sort?: "modified" | "newest";
}

export function validateVaultSearch(search: Record<string, unknown>): VaultSearch {
  const out: VaultSearch = {};
  const folder = search["folder"];
  if (typeof folder === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(folder)) out.folder = folder;
  if (search["view"] === "list") out.view = "list";
  const sort = search["sort"];
  if (sort === "modified" || sort === "newest") out.sort = sort;
  return out;
}

/** Turns "work, #reading , Work" into ["work", "reading"]. */
export function parseTags(text: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const part of text.split(",")) {
    const tag = part.trim().replace(/^#+/, "").slice(0, 30);
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length === 12) break;
  }
  return tags;
}

/** The address-bar state for a place in the vault; defaults (top level, grid, A to Z) are left out. */
export function buildVaultSearch(folderId: string | null, view: "grid" | "list", sort: VaultSort): VaultSearch {
  const out: VaultSearch = {};
  if (folderId) out.folder = folderId;
  if (view === "list") out.view = "list";
  if (sort !== "name") out.sort = sort;
  return out;
}

/** True when a place in the vault can still be opened: the top level, or a folder whose whole path is not in the trash. */
export function isReachable(liveFolders: TreeFolder[], folderId: string | null): boolean {
  return folderId === null || breadcrumbsFor(liveFolders, folderId) !== null;
}

export const TRASH_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days an item has left in the trash before it is removed for good; 0 once the 30 days are up. */
export function daysUntilPurge(trashedAt: string, now: number = Date.now()): number {
  const left = new Date(trashedAt).getTime() + TRASH_DAYS * DAY_MS - now;
  return Math.max(0, Math.ceil(left / DAY_MS));
}
