-- Store a small company logo only when requested by an administrator.
-- The existing logo_url column is reused; no other company fields are changed.
CREATE OR REPLACE FUNCTION public.update_company_logo_v1(p_company_id uuid, p_logo_data text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(
    public.is_super_admin() OR EXISTS (
      SELECT 1 FROM public.user_companies
      WHERE auth_id = auth.uid() AND company_id = p_company_id
        AND lower(role::text) IN ('admin', 'superadmin')
    ), false
  ) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  IF p_logo_data IS NOT NULL AND p_logo_data <> '' AND
     (length(p_logo_data) > 100000 OR p_logo_data !~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]*={0,2}$') THEN
    RAISE EXCEPTION 'Invalid logo image' USING ERRCODE = '22023';
  END IF;
  UPDATE public.companies SET logo_url = NULLIF(p_logo_data, '') WHERE id = p_company_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Company not found' USING ERRCODE = 'P0002'; END IF;
END;
$function$;
REVOKE ALL ON FUNCTION public.update_company_logo_v1(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_company_logo_v1(uuid, text) TO authenticated;

