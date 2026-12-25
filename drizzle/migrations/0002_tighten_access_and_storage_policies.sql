REVOKE ALL ON public.profiles, public.folders, public.links FROM anon;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.profiles FROM authenticated;
GRANT UPDATE (display_name, avatar_url) ON public.profiles TO authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.folders, public.links FROM authenticated;

CREATE POLICY "Users can view their own vault files"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'vault-files' AND (storage.foldername(name))[1] = (select auth.uid())::text);

CREATE POLICY "Users can upload their own vault files"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'vault-files'
  AND (storage.foldername(name))[1] = (select auth.uid())::text
  AND name !~* '\.(exe|bat|cmd|sh|msi|apk|js)[\s.]*$'
);

CREATE POLICY "Users can update their own vault files"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'vault-files' AND (storage.foldername(name))[1] = (select auth.uid())::text)
WITH CHECK (
  bucket_id = 'vault-files'
  AND (storage.foldername(name))[1] = (select auth.uid())::text
  AND name !~* '\.(exe|bat|cmd|sh|msi|apk|js)[\s.]*$'
);

CREATE POLICY "Users can delete their own vault files"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'vault-files' AND (storage.foldername(name))[1] = (select auth.uid())::text);