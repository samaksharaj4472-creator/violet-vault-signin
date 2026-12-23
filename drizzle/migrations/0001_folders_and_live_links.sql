CREATE TABLE public.folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  parent_id uuid REFERENCES public.folders(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  color text NOT NULL DEFAULT 'violet' CHECK (char_length(color) <= 20),
  icon text NOT NULL DEFAULT 'folder' CHECK (char_length(icon) <= 20),
  trashed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX folders_user_parent_idx ON public.folders (user_id, parent_id);
CREATE INDEX folders_parent_idx ON public.folders (parent_id);

CREATE TABLE public.links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  folder_id uuid REFERENCES public.folders(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),
  url text NOT NULL CHECK (url ~* '^https?://[^[:space:]]+$' AND char_length(url) <= 2048),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 1000),
  tags text[] NOT NULL DEFAULT '{}' CHECK (cardinality(tags) <= 12),
  icon text CHECK (icon IS NULL OR char_length(icon) <= 20),
  favicon_url text CHECK (favicon_url IS NULL OR (favicon_url ~* '^https?://' AND char_length(favicon_url) <= 2048)),
  preview_image_url text CHECK (preview_image_url IS NULL OR (preview_image_url ~* '^https?://' AND char_length(preview_image_url) <= 2048)),
  open_count integer NOT NULL DEFAULT 0,
  last_opened_at timestamptz,
  last_checked_at timestamptz,
  last_check_ok boolean,
  trashed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX links_user_folder_idx ON public.links (user_id, folder_id);
CREATE INDEX links_folder_idx ON public.links (folder_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.folders, public.links TO authenticated;
GRANT ALL ON public.folders, public.links TO service_role;

ALTER TABLE public.folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.links ENABLE ROW LEVEL SECURITY;

-- Used by the policies below: a policy on folders cannot query folders itself.
CREATE OR REPLACE FUNCTION public.owns_folder(_folder_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.folders WHERE id = _folder_id AND user_id = (select auth.uid()));
$$;

REVOKE EXECUTE ON FUNCTION public.owns_folder(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.owns_folder(uuid) TO authenticated;

CREATE POLICY "Users can view their own folders" ON public.folders
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Users can create their own folders" ON public.folders
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()) AND (parent_id IS NULL OR public.owns_folder(parent_id)));
CREATE POLICY "Users can update their own folders" ON public.folders
  FOR UPDATE TO authenticated USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()) AND (parent_id IS NULL OR public.owns_folder(parent_id)));
CREATE POLICY "Users can delete their own folders" ON public.folders
  FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

CREATE POLICY "Users can view their own links" ON public.links
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Users can create their own links" ON public.links
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()) AND (folder_id IS NULL OR public.owns_folder(folder_id)));
CREATE POLICY "Users can update their own links" ON public.links
  FOR UPDATE TO authenticated USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()) AND (folder_id IS NULL OR public.owns_folder(folder_id)));
CREATE POLICY "Users can delete their own links" ON public.links
  FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

-- A folder can never sit inside itself or one of its own subfolders.
CREATE OR REPLACE FUNCTION public.folders_guard_parent()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  cur uuid := NEW.parent_id;
  steps integer := 0;
BEGIN
  WHILE cur IS NOT NULL LOOP
    IF cur = NEW.id THEN
      RAISE EXCEPTION 'A folder cannot be moved inside itself';
    END IF;
    steps := steps + 1;
    IF steps > 100 THEN
      RAISE EXCEPTION 'Folders are nested too deeply';
    END IF;
    SELECT parent_id INTO cur FROM public.folders WHERE id = cur;
    IF NOT FOUND THEN
      cur := NULL;
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

CREATE TRIGGER folders_guard_parent
  BEFORE INSERT OR UPDATE OF parent_id ON public.folders
  FOR EACH ROW EXECUTE FUNCTION public.folders_guard_parent();

-- Opening a link or checking it must not count as an edit, so only real edits touch updated_at.
CREATE TRIGGER folders_set_updated_at
  BEFORE UPDATE OF name, color, icon, parent_id, trashed_at ON public.folders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER links_set_updated_at
  BEFORE UPDATE OF name, url, description, tags, icon, folder_id, favicon_url, preview_image_url, trashed_at ON public.links
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.record_link_open(_link_id uuid)
RETURNS void
LANGUAGE sql
SET search_path = public
AS $$
  UPDATE public.links
  SET open_count = open_count + 1, last_opened_at = now()
  WHERE id = _link_id AND user_id = (select auth.uid());
$$;

REVOKE EXECUTE ON FUNCTION public.record_link_open(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.record_link_open(uuid) TO authenticated;

-- Copies a folder with everything inside it. Runs as the caller, so the access rules above apply.
CREATE OR REPLACE FUNCTION public.copy_folder(_source_id uuid, _target_parent_id uuid, _new_name text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  id_map jsonb := '{}'::jsonb;
  r record;
  new_id uuid;
  root_new uuid;
BEGIN
  FOR r IN
    WITH RECURSIVE tree AS (
      SELECT f.id, f.parent_id, f.name, f.color, f.icon, 0 AS depth
      FROM public.folders f
      WHERE f.id = _source_id AND f.user_id = (select auth.uid()) AND f.trashed_at IS NULL
      UNION ALL
      SELECT c.id, c.parent_id, c.name, c.color, c.icon, t.depth + 1
      FROM public.folders c
      JOIN tree t ON c.parent_id = t.id
      WHERE c.trashed_at IS NULL AND t.depth < 100
    )
    SELECT * FROM tree ORDER BY depth
  LOOP
    new_id := gen_random_uuid();
    INSERT INTO public.folders (id, user_id, parent_id, name, color, icon)
    VALUES (
      new_id,
      (select auth.uid()),
      CASE WHEN r.depth = 0 THEN _target_parent_id ELSE (id_map ->> r.parent_id::text)::uuid END,
      CASE WHEN r.depth = 0 THEN COALESCE(NULLIF(btrim(_new_name), ''), r.name) ELSE r.name END,
      r.color,
      r.icon
    );
    id_map := id_map || jsonb_build_object(r.id::text, new_id::text);
    IF r.depth = 0 THEN
      root_new := new_id;
    END IF;
  END LOOP;

  IF root_new IS NULL THEN
    RAISE EXCEPTION 'Folder not found';
  END IF;

  INSERT INTO public.links (user_id, folder_id, name, url, description, tags, icon, favicon_url, preview_image_url)
  SELECT (select auth.uid()), (id_map ->> l.folder_id::text)::uuid, l.name, l.url, l.description, l.tags, l.icon, l.favicon_url, l.preview_image_url
  FROM public.links l
  WHERE l.user_id = (select auth.uid()) AND l.trashed_at IS NULL AND l.folder_id IS NOT NULL AND id_map ? l.folder_id::text;

  RETURN root_new;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.copy_folder(uuid, uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.copy_folder(uuid, uuid, text) TO authenticated;