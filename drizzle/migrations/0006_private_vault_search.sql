CREATE FUNCTION public.search_vault(_query text, _offset integer DEFAULT 0)
RETURNS TABLE(id uuid, name text, kind text, url text, parent_id uuid, location text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
WITH RECURSIVE live AS (
 SELECT f.id, f.parent_id, f.name, ('My Vault / ' || f.name) AS path, ARRAY[f.id] AS visited
 FROM public.folders f WHERE f.user_id = auth.uid() AND f.trashed_at IS NULL AND f.parent_id IS NULL
 UNION ALL
 SELECT f.id, f.parent_id, f.name, (p.path || ' / ' || f.name), p.visited || f.id
 FROM public.folders f JOIN live p ON f.parent_id = p.id
 WHERE f.user_id = auth.uid() AND f.trashed_at IS NULL AND NOT f.id = ANY(p.visited)
), matches AS (
 SELECT f.id, f.name, 'folder'::text AS kind, NULL::text AS url, f.parent_id,
 coalesce(p.path, 'My Vault') AS location
 FROM live f LEFT JOIN live p ON p.id = f.parent_id
 WHERE strpos(lower(f.name), lower(left(btrim(_query), 200))) > 0
 UNION ALL
 SELECT l.id, l.name, 'link'::text, l.url, l.folder_id, coalesce(f.path, 'My Vault')
 FROM public.links l LEFT JOIN live f ON f.id = l.folder_id
 WHERE l.user_id = auth.uid() AND l.trashed_at IS NULL AND (l.folder_id IS NULL OR f.id IS NOT NULL)
 AND (strpos(lower(l.name), lower(left(btrim(_query), 200))) > 0
 OR strpos(lower(l.url), lower(left(btrim(_query), 200))) > 0
 OR EXISTS (SELECT 1 FROM unnest(l.tags) t WHERE strpos(lower(t), lower(left(btrim(_query), 200))) > 0))
)
SELECT m.* FROM matches m WHERE btrim(_query) <> '' ORDER BY lower(m.name), m.kind, m.id LIMIT 20 OFFSET greatest(0, least(_offset, 100000));
$$;
REVOKE ALL ON FUNCTION public.search_vault(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_vault(text, integer) TO authenticated;