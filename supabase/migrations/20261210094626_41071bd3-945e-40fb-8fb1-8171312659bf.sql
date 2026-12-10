CREATE POLICY "Private case data is unavailable through the public API" ON public.lost_found_reports FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY "Private case data is unavailable through the public API" ON public.report_images FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY "Private case data is unavailable through the public API" ON public.report_matches FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY "Private case data is unavailable through the public API" ON public.report_verifications FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY "Private case data is unavailable through the public API" ON public.report_events FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY "Private case data is unavailable through the public API" ON public.report_request_limits FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

DROP POLICY "Authorized administrators manage campus locations" ON public.campus_locations;
CREATE POLICY "Authorized administrators manage campus locations" ON public.campus_locations FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = (SELECT auth.uid())
      AND role IN ('admin'::public.app_role, 'coordinator'::public.app_role)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = (SELECT auth.uid())
      AND role IN ('admin'::public.app_role, 'coordinator'::public.app_role)
  )
);

DROP POLICY "Administrators can view private lost-and-found images" ON storage.objects;
CREATE POLICY "Administrators can view private lost-and-found images" ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'lost-found-evidence'
  AND EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = (SELECT auth.uid())
      AND role IN ('admin'::public.app_role, 'coordinator'::public.app_role)
  )
);

DROP FUNCTION public.has_role(uuid, public.app_role);
