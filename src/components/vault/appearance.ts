import {
  Book,
  Bookmark,
  Briefcase,
  Code2,
  Folder,
  Heart,
  Image,
  Music,
  Newspaper,
  PlayCircle,
  ShoppingBag,
  Star,
  type LucideIcon,
} from "lucide-react";

// The colours and icons a person can give a folder or a Live Link.

export const FOLDER_COLORS = ["violet", "pink", "blue", "green", "amber", "slate"] as const;

export function folderColorVar(color: string): string {
  return `var(--folder-${(FOLDER_COLORS as readonly string[]).includes(color) ? color : "violet"})`;
}

export const FOLDER_ICONS: Record<string, LucideIcon> = {
  folder: Folder,
  star: Star,
  heart: Heart,
  work: Briefcase,
  book: Book,
  music: Music,
  image: Image,
  code: Code2,
};

export function folderIcon(name: string): LucideIcon {
  return FOLDER_ICONS[name] ?? Folder;
}

export const LINK_ICONS: Record<string, LucideIcon> = {
  bookmark: Bookmark,
  video: PlayCircle,
  shop: ShoppingBag,
  news: Newspaper,
  code: Code2,
  star: Star,
};
