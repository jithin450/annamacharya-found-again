DROP POLICY "Authorized administrators manage campus locations" ON public.campus_locations;
CREATE POLICY "Only administrators manage campus locations" ON public.campus_locations FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = (SELECT auth.uid())
      AND role = 'admin'::public.app_role
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = (SELECT auth.uid())
      AND role = 'admin'::public.app_role
  )
);

DROP POLICY "Administrators can view private lost-and-found images" ON storage.objects;
CREATE POLICY "Only administrators can view private lost-and-found images" ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'lost-found-evidence'
  AND EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = (SELECT auth.uid())
      AND role = 'admin'::public.app_role
  )
);
