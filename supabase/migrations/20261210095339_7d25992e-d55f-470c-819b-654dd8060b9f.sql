ALTER TABLE public.report_images ADD COLUMN analysis_status text NOT NULL DEFAULT 'pending';
ALTER TABLE public.report_images ADD COLUMN analysis_error text;
ALTER TABLE public.report_matches ADD COLUMN handover_scheduled_at timestamptz;
ALTER TABLE public.report_matches ADD COLUMN lost_party_confirmed_at timestamptz;
ALTER TABLE public.report_matches ADD COLUMN found_party_confirmed_at timestamptz;