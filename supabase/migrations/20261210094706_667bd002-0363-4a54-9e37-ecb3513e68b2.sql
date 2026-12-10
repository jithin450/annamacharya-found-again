CREATE INDEX report_images_report_id_idx ON public.report_images(report_id);
CREATE INDEX report_events_report_id_idx ON public.report_events(report_id);
CREATE INDEX report_matches_found_report_id_idx ON public.report_matches(found_report_id);
CREATE INDEX report_verifications_claimant_report_id_idx ON public.report_verifications(claimant_report_id);
CREATE INDEX report_verifications_match_id_idx ON public.report_verifications(match_id);
CREATE INDEX report_verifications_reviewed_by_idx ON public.report_verifications(reviewed_by);
