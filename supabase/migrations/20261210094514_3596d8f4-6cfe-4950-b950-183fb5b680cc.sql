CREATE TYPE public.app_role AS ENUM ('admin', 'coordinator');

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Administrators can read their own profile" ON public.profiles FOR SELECT TO authenticated USING ((SELECT auth.uid()) = id);
CREATE POLICY "Administrators can update their own profile" ON public.profiles FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = id) WITH CHECK ((SELECT auth.uid()) = id);

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Administrators can read their own roles" ON public.user_roles FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  );
$$;

CREATE OR REPLACE FUNCTION public.create_administrator_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    NULLIF(NEW.raw_user_meta_data ->> 'avatar_url', '')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER create_administrator_profile_after_auth_user
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.create_administrator_profile();
REVOKE EXECUTE ON FUNCTION public.create_administrator_profile() FROM PUBLIC, anon, authenticated;

CREATE TABLE public.lost_found_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE,
  token_hash text NOT NULL,
  report_type text NOT NULL,
  category text NOT NULL,
  object_type text NOT NULL,
  description text NOT NULL,
  brand text,
  model text,
  primary_color text,
  secondary_colors text[] NOT NULL DEFAULT '{}',
  material text,
  texture text,
  visible_markings text[] NOT NULL DEFAULT '{}',
  stickers text[] NOT NULL DEFAULT '{}',
  damages text[] NOT NULL DEFAULT '{}',
  distinctive_features text[] NOT NULL DEFAULT '{}',
  visible_text text[] NOT NULL DEFAULT '{}',
  location_text text NOT NULL,
  occurred_at timestamptz,
  reporter_email text,
  reporter_phone text,
  status text NOT NULL DEFAULT 'received',
  visual_fingerprint jsonb,
  image_quality text,
  analysis_confidence numeric,
  verification_status text NOT NULL DEFAULT 'not_started',
  recovery_status text NOT NULL DEFAULT 'not_started',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.lost_found_reports TO service_role;
ALTER TABLE public.lost_found_reports ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.report_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES public.lost_found_reports(id) ON DELETE CASCADE,
  object_path text NOT NULL UNIQUE,
  view_label text NOT NULL,
  content_type text NOT NULL,
  byte_size bigint NOT NULL,
  per_image_analysis jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.report_images TO service_role;
ALTER TABLE public.report_images ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.report_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lost_report_id uuid NOT NULL REFERENCES public.lost_found_reports(id) ON DELETE CASCADE,
  found_report_id uuid NOT NULL REFERENCES public.lost_found_reports(id) ON DELETE CASCADE,
  visual_score numeric,
  description_score numeric,
  category_score numeric,
  location_score numeric,
  timestamp_score numeric,
  distinctive_feature_score numeric,
  overall_score numeric,
  matching_characteristics text[] NOT NULL DEFAULT '{}',
  contradictory_characteristics text[] NOT NULL DEFAULT '{}',
  missing_evidence text[] NOT NULL DEFAULT '{}',
  explanation text NOT NULL DEFAULT '',
  review_status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (lost_report_id, found_report_id)
);
GRANT ALL ON public.report_matches TO service_role;
ALTER TABLE public.report_matches ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.report_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.report_matches(id) ON DELETE CASCADE,
  claimant_report_id uuid NOT NULL REFERENCES public.lost_found_reports(id) ON DELETE CASCADE,
  questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  expected_answers jsonb NOT NULL DEFAULT '[]'::jsonb,
  submitted_answers jsonb,
  assessment jsonb,
  status text NOT NULL DEFAULT 'pending',
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.report_verifications TO service_role;
ALTER TABLE public.report_verifications ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.report_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES public.lost_found_reports(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  actor_role text NOT NULL DEFAULT 'system',
  event_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.report_events TO service_role;
ALTER TABLE public.report_events ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.report_request_limits (
  bucket_key text NOT NULL,
  window_start timestamptz NOT NULL,
  request_count integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (bucket_key, window_start)
);
GRANT ALL ON public.report_request_limits TO service_role;
ALTER TABLE public.report_request_limits ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.consume_report_request_limit(
  p_bucket_key text,
  p_window_start timestamptz,
  p_max_requests integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_count integer;
BEGIN
  INSERT INTO public.report_request_limits (bucket_key, window_start, request_count)
  VALUES (p_bucket_key, p_window_start, 1)
  ON CONFLICT (bucket_key, window_start)
  DO UPDATE SET
    request_count = public.report_request_limits.request_count + 1,
    updated_at = now()
  RETURNING request_count INTO current_count;
  RETURN current_count <= p_max_requests;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.consume_report_request_limit(text, timestamptz, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_report_request_limit(text, timestamptz, integer) TO service_role;

CREATE TABLE public.campus_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  building text,
  details text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campus_locations TO authenticated;
GRANT ALL ON public.campus_locations TO service_role;
ALTER TABLE public.campus_locations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authorized administrators manage campus locations" ON public.campus_locations FOR ALL TO authenticated
USING (
  (SELECT public.has_role((SELECT auth.uid()), 'admin'))
  OR (SELECT public.has_role((SELECT auth.uid()), 'coordinator'))
)
WITH CHECK (
  (SELECT public.has_role((SELECT auth.uid()), 'admin'))
  OR (SELECT public.has_role((SELECT auth.uid()), 'coordinator'))
);

CREATE OR REPLACE FUNCTION public.update_lost_found_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.update_lost_found_updated_at() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER update_profiles_timestamp BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_lost_found_updated_at();
CREATE TRIGGER update_reports_timestamp BEFORE UPDATE ON public.lost_found_reports FOR EACH ROW EXECUTE FUNCTION public.update_lost_found_updated_at();
CREATE TRIGGER update_matches_timestamp BEFORE UPDATE ON public.report_matches FOR EACH ROW EXECUTE FUNCTION public.update_lost_found_updated_at();
CREATE TRIGGER update_verifications_timestamp BEFORE UPDATE ON public.report_verifications FOR EACH ROW EXECUTE FUNCTION public.update_lost_found_updated_at();
CREATE TRIGGER update_locations_timestamp BEFORE UPDATE ON public.campus_locations FOR EACH ROW EXECUTE FUNCTION public.update_lost_found_updated_at();

REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

CREATE POLICY "Administrators can view private lost-and-found images" ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'lost-found-evidence'
  AND (
    (SELECT public.has_role((SELECT auth.uid()), 'admin'))
    OR (SELECT public.has_role((SELECT auth.uid()), 'coordinator'))
  )
);
