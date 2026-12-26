ALTER TABLE public.folders ADD COLUMN is_favorite boolean NOT NULL DEFAULT false;
ALTER TABLE public.links ADD COLUMN is_favorite boolean NOT NULL DEFAULT false;

CREATE INDEX folders_user_favorite_idx ON public.folders (user_id) WHERE is_favorite;
CREATE INDEX links_user_favorite_idx ON public.links (user_id) WHERE is_favorite;
CREATE INDEX folders_user_trashed_idx ON public.folders (user_id, trashed_at) WHERE trashed_at IS NOT NULL;
CREATE INDEX links_user_trashed_idx ON public.links (user_id, trashed_at) WHERE trashed_at IS NOT NULL;

-- Removes the caller's own items that have been in the trash for 30 days. Runs as the caller, so the access rules apply.
CREATE OR REPLACE FUNCTION public.purge_old_trash()
RETURNS void
LANGUAGE sql
SET search_path = public
AS $$
  DELETE FROM public.links
  WHERE user_id = (select auth.uid()) AND trashed_at IS NOT NULL AND trashed_at < now() - interval '30 days';
  DELETE FROM public.folders
  WHERE user_id = (select auth.uid()) AND trashed_at IS NOT NULL AND trashed_at < now() - interval '30 days';
$$;

REVOKE EXECUTE ON FUNCTION public.purge_old_trash() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.purge_old_trash() TO authenticated;