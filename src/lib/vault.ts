import { queryOptions } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

// Everything here runs as the signed-in person: the database only returns and accepts their own rows.

export interface Folder {
  id: string;
  parentId: string | null;
  name: string;
  color: string;
  icon: string;
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LinkItem {
  id: string;
  folderId: string | null;
  name: string;
  url: string;
  description: string;
  tags: string[];
  icon: string | null;
  faviconUrl: string | null;
  previewImageUrl: string | null;
  openCount: number;
  lastOpenedAt: string | null;
  lastCheckedAt: string | null;
  lastCheckOk: boolean | null;
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FolderInput {
  name: string;
  color: string;
  icon: string;
}

export interface LinkInput {
  name: string;
  url: string;
  description: string;
  tags: string[];
  icon: string | null;
  faviconUrl: string | null;
  previewImageUrl: string | null;
}

const FOLDER_COLUMNS = "id, parent_id, name, color, icon, is_favorite, created_at, updated_at";
const LINK_COLUMNS =
  "id, folder_id, name, url, description, tags, icon, favicon_url, preview_image_url, open_count, last_opened_at, last_checked_at, last_check_ok, is_favorite, created_at, updated_at";

type FolderRow = Pick<Tables<"folders">, "id" | "parent_id" | "name" | "color" | "icon" | "is_favorite" | "created_at" | "updated_at">;
type LinkRow = Omit<Tables<"links">, "user_id" | "trashed_at">;

const toFolder = (row: FolderRow): Folder => ({
  id: row.id,
  parentId: row.parent_id,
  name: row.name,
  color: row.color,
  icon: row.icon,
  isFavorite: row.is_favorite,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const toLink = (row: LinkRow): LinkItem => ({
  id: row.id,
  folderId: row.folder_id,
  name: row.name,
  url: row.url,
  description: row.description,
  tags: row.tags,
  icon: row.icon,
  faviconUrl: row.favicon_url,
  previewImageUrl: row.preview_image_url,
  openCount: row.open_count,
  lastOpenedAt: row.last_opened_at,
  lastCheckedAt: row.last_checked_at,
  lastCheckOk: row.last_check_ok,
  isFavorite: row.is_favorite,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const PAGE = 1000;

// All of a person's folders: the tree, breadcrumbs and the move picker are built from this one list.
export const foldersQueryOptions = (userId: string) =>
  queryOptions({
    queryKey: ["folders", userId],
    queryFn: async (): Promise<Folder[]> => {
      const rows: Folder[] = [];
      for (;;) {
        const { data, error } = await supabase
          .from("folders")
          .select(FOLDER_COLUMNS)
          .eq("user_id", userId)
          .is("trashed_at", null)
          .order("created_at")
          .order("id")
          .range(rows.length, rows.length + PAGE - 1);
        if (error) throw new Error("Could not load your folders");
        rows.push(...data.map(toFolder));
        if (data.length < PAGE && (data.length === 0 || rows.length % PAGE !== 0)) break;
      }
      return rows;
    },
  });

export const linksQueryOptions = (userId: string, folderId: string | null) =>
  queryOptions({
    queryKey: ["links", userId, folderId],
    queryFn: async (): Promise<LinkItem[]> => {
      const rows: LinkItem[] = [];
      for (;;) {
        const base = supabase.from("links").select(LINK_COLUMNS).eq("user_id", userId).is("trashed_at", null);
        const scoped = folderId === null ? base.is("folder_id", null) : base.eq("folder_id", folderId);
        const { data, error } = await scoped
          .order("created_at")
          .order("id")
          .range(rows.length, rows.length + PAGE - 1);
        if (error) throw new Error("Could not load your links");
        rows.push(...data.map(toLink));
        if (data.length < PAGE && (data.length === 0 || rows.length % PAGE !== 0)) break;
      }
      return rows;
    },
  });

function fail(message: string): never {
  throw new Error(message);
}

export async function createFolder(parentId: string | null, input: FolderInput): Promise<void> {
  const { error } = await supabase.from("folders").insert({ parent_id: parentId, ...input });
  if (error) fail("Could not create the folder");
}

export async function updateFolder(id: string, input: FolderInput): Promise<void> {
  const { error } = await supabase.from("folders").update(input).eq("id", id);
  if (error) fail("Could not save the folder");
}

export async function moveFolder(id: string, parentId: string | null): Promise<void> {
  const { error } = await supabase.from("folders").update({ parent_id: parentId }).eq("id", id);
  if (error) fail("Could not move the folder there");
}

export async function setFolderTrashed(id: string, trashed: boolean): Promise<void> {
  const { error } = await supabase
    .from("folders")
    .update({ trashed_at: trashed ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) fail(trashed ? "Could not delete the folder" : "Could not bring the folder back");
}

export async function copyFolder(id: string, parentId: string | null, name: string): Promise<void> {
  const args = parentId === null ? { _source_id: id, _new_name: name } : { _source_id: id, _target_parent_id: parentId, _new_name: name };
  const { error } = await supabase.rpc("copy_folder", args as never);
  if (error) fail("Could not copy the folder");
}

const linkColumns = (input: LinkInput) => ({
  name: input.name,
  url: input.url,
  description: input.description,
  tags: input.tags,
  icon: input.icon,
  favicon_url: input.faviconUrl,
  preview_image_url: input.previewImageUrl,
});

export async function createLink(folderId: string | null, input: LinkInput): Promise<void> {
  const { error } = await supabase.from("links").insert({ folder_id: folderId, ...linkColumns(input) });
  if (error) fail("Could not save the link");
}

export async function updateLink(id: string, input: LinkInput): Promise<void> {
  const { error } = await supabase.from("links").update(linkColumns(input)).eq("id", id);
  if (error) fail("Could not save the link");
}

export async function moveLink(id: string, folderId: string | null): Promise<void> {
  const { error } = await supabase.from("links").update({ folder_id: folderId }).eq("id", id);
  if (error) fail("Could not move the link there");
}

export async function setLinkTrashed(id: string, trashed: boolean): Promise<void> {
  const { error } = await supabase
    .from("links")
    .update({ trashed_at: trashed ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) fail(trashed ? "Could not delete the link" : "Could not bring the link back");
}

export async function recordLinkOpen(id: string): Promise<void> {
  const { error } = await supabase.rpc("record_link_open", { _link_id: id });
  if (error) fail("Could not record the visit");
}

// ----- Favorites -----

export const favoriteLinksQueryOptions = (userId: string) =>
  queryOptions({
    queryKey: ["links", userId, "favorites"],
    queryFn: async (): Promise<LinkItem[]> => {
      const rows: LinkItem[] = [];
      for (;;) {
        const { data, error } = await supabase
          .from("links")
          .select(LINK_COLUMNS)
          .eq("user_id", userId)
          .eq("is_favorite", true)
          .is("trashed_at", null)
          .order("created_at")
          .order("id")
          .range(rows.length, rows.length + PAGE - 1);
        if (error) throw new Error("Could not load your favorites");
        rows.push(...data.map(toLink));
        if (data.length < PAGE) break;
      }
      return rows;
    },
  });

export async function setFolderFavorite(id: string, favorite: boolean): Promise<void> {
  const { error } = await supabase.from("folders").update({ is_favorite: favorite }).eq("id", id);
  if (error) fail("Could not update your favorites");
}

export async function setLinkFavorite(id: string, favorite: boolean): Promise<void> {
  const { error } = await supabase.from("links").update({ is_favorite: favorite }).eq("id", id);
  if (error) fail("Could not update your favorites");
}

// ----- Trash -----

export interface TrashedFolder extends Folder {
  trashedAt: string;
}

export interface TrashedLink extends LinkItem {
  trashedAt: string;
}

export interface Trash {
  folders: TrashedFolder[];
  links: TrashedLink[];
}

export const trashQueryOptions = (userId: string) =>
  queryOptions({
    queryKey: ["trash", userId],
    queryFn: async (): Promise<Trash> => {
      // Items that have sat in the trash for 30 days are removed for good before the list is read.
      const purge = await supabase.rpc("purge_old_trash");
      if (purge.error) throw new Error("Could not load your trash");

      const folders: TrashedFolder[] = [];
      for (;;) {
        const { data, error } = await supabase
          .from("folders")
          .select(`${FOLDER_COLUMNS}, trashed_at`)
          .eq("user_id", userId)
          .not("trashed_at", "is", null)
          .order("trashed_at", { ascending: false })
          .order("id")
          .range(folders.length, folders.length + PAGE - 1);
        if (error) throw new Error("Could not load your trash");
        for (const row of data) if (row.trashed_at) folders.push({ ...toFolder(row), trashedAt: row.trashed_at });
        if (data.length < PAGE) break;
      }

      const links: TrashedLink[] = [];
      for (;;) {
        const { data, error } = await supabase
          .from("links")
          .select(`${LINK_COLUMNS}, trashed_at`)
          .eq("user_id", userId)
          .not("trashed_at", "is", null)
          .order("trashed_at", { ascending: false })
          .order("id")
          .range(links.length, links.length + PAGE - 1);
        if (error) throw new Error("Could not load your trash");
        for (const row of data) if (row.trashed_at) links.push({ ...toLink(row), trashedAt: row.trashed_at });
        if (data.length < PAGE) break;
      }
      return { folders, links };
    },
  });

/** Brings a folder back; `toTop` puts it at the top of the vault when its old place is gone. */
export async function restoreFolder(id: string, toTop: boolean): Promise<void> {
  const { error } = await supabase
    .from("folders")
    .update(toTop ? { trashed_at: null, parent_id: null } : { trashed_at: null })
    .eq("id", id);
  if (error) fail("Could not bring the folder back");
}

export async function restoreLink(id: string, toTop: boolean): Promise<void> {
  const { error } = await supabase
    .from("links")
    .update(toTop ? { trashed_at: null, folder_id: null } : { trashed_at: null })
    .eq("id", id);
  if (error) fail("Could not bring the link back");
}

// Only items already in the trash can be removed for good.
export async function deleteFolderForever(id: string): Promise<void> {
  const { error } = await supabase.from("folders").delete().eq("id", id).not("trashed_at", "is", null);
  if (error) fail("Could not delete the folder");
}

export async function deleteLinkForever(id: string): Promise<void> {
  const { error } = await supabase.from("links").delete().eq("id", id).not("trashed_at", "is", null);
  if (error) fail("Could not delete the link");
}

export async function emptyTrash(userId: string): Promise<void> {
  const links = await supabase.from("links").delete().eq("user_id", userId).not("trashed_at", "is", null);
  if (links.error) fail("Could not empty the trash");
  const folders = await supabase.from("folders").delete().eq("user_id", userId).not("trashed_at", "is", null);
  if (folders.error) fail("Could not empty the trash");
}
