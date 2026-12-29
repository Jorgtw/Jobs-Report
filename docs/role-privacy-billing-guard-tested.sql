CREATE OR REPLACE FUNCTION public.get_project_billing_summary(p_company_id uuid, p_start_date date, p_end_date date)
 RETURNS TABLE(project_id uuid, project_title text, hourly_rate numeric, total_ordinary_hours numeric, total_overtime_hours numeric, total_festive_hours numeric, total_night_hours numeric, total_hours numeric, total_billed_amount numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF auth.uid() IS NULL OR NOT (
      EXISTS (SELECT 1 FROM public.user_companies uc WHERE uc.auth_id=auth.uid() AND uc.company_id=p_company_id AND lower(uc.role::text) IN ('admin','superadmin'))
      OR EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.workers w ON w.id=ur.user_id WHERE w.auth_id=auth.uid() AND lower(ur.role::text)='superadmin')
    ) THEN RAISE EXCEPTION 'Administrative access required' USING ERRCODE='42501'; END IF;
    RETURN QUERY
    SELECT 
        p.id AS project_id,
        p.title::TEXT AS project_title,
        p.hourly_rate AS hourly_rate,
        
        -- Sum of hours filtered strictly on the database using index scans
        COALESCE(SUM(r.ordinary_hours), 0.00) AS total_ordinary_hours,
        COALESCE(SUM(r.overtime_hours), 0.00) AS total_overtime_hours,
        COALESCE(SUM(r.festive_hours), 0.00) AS total_festive_hours,
        COALESCE(SUM(r.night_hours), 0.00) AS total_night_hours,
        
        -- Level 1 total hours (Database is the Single Source of Truth)
        COALESCE(SUM(r.ordinary_hours + r.overtime_hours + r.festive_hours + r.night_hours), 0.00) AS total_hours,
        
        -- Level 2 billing calculation
        COALESCE(SUM(r.ordinary_hours + r.overtime_hours + r.festive_hours + r.night_hours), 0.00) * p.hourly_rate AS total_billed_amount
    FROM public.projects p
    LEFT JOIN public.reports r ON r.project_id = p.id AND r.date >= p_start_date AND r.date <= p_end_date
    WHERE p.company_id = p_company_id
    GROUP BY p.id, p.title, p.hourly_rate;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.get_project_billing_summary(p_company_id uuid, p_start_date date, p_end_date date, p_client_id uuid DEFAULT NULL::uuid, p_project_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(project_id uuid, project_title text, hourly_rate numeric, total_ordinary_hours numeric, total_overtime_hours numeric, total_festive_hours numeric, total_night_hours numeric, total_hours numeric, total_billed_amount numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF auth.uid() IS NULL OR NOT (
      EXISTS (SELECT 1 FROM public.user_companies uc WHERE uc.auth_id=auth.uid() AND uc.company_id=p_company_id AND lower(uc.role::text) IN ('admin','superadmin'))
      OR EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.workers w ON w.id=ur.user_id WHERE w.auth_id=auth.uid() AND lower(ur.role::text)='superadmin')
    ) THEN RAISE EXCEPTION 'Administrative access required' USING ERRCODE='42501'; END IF;
    RETURN QUERY
    WITH report_hours AS (
        SELECT 
            r.project_id,
            COALESCE(r.ordinary_hours, 0) AS ord,
            COALESCE(r.overtime_hours, 0) AS ext,
            COALESCE(r.festive_hours, 0) AS fst,
            COALESCE(r.night_hours, 0) AS ngt,
            COALESCE(r.total_hours, 0) AS tot
        FROM public.reports r
        WHERE r.date >= p_start_date AND r.date <= p_end_date
        
        UNION ALL
        
        SELECT 
            r.project_id,
            COALESCE(rw.ordinary_hours, 0) AS ord,
            COALESCE(rw.overtime_hours, 0) AS ext,
            COALESCE(rw.festive_hours, 0) AS fst,
            COALESCE(rw.night_hours, 0) AS ngt,
            COALESCE(rw.hours, 0) AS tot
        FROM public.rapportini_workers rw
        JOIN public.reports r ON r.id = rw.rapportino_id
        WHERE r.date >= p_start_date AND r.date <= p_end_date
    )
    SELECT 
        p.id AS project_id,
        p.title::TEXT AS project_title,
        p.hourly_rate AS hourly_rate,
        COALESCE(SUM(h.ord), 0.00) AS total_ordinary_hours,
        COALESCE(SUM(h.ext), 0.00) AS total_overtime_hours,
        COALESCE(SUM(h.fst), 0.00) AS total_festive_hours,
        COALESCE(SUM(h.ngt), 0.00) AS total_night_hours,
        COALESCE(SUM(h.tot), 0.00) AS total_hours,
        COALESCE(SUM(h.tot * p.hourly_rate), 0.00) AS total_billed_amount
    FROM public.projects p
    LEFT JOIN report_hours h ON h.project_id = p.id
    WHERE p.company_id = p_company_id
      AND (p_client_id IS NULL OR p.client_id = p_client_id)
      AND (p_project_id IS NULL OR p.id = p_project_id)
    GROUP BY p.id, p.title, p.hourly_rate;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.get_project_billing_totals(p_company_id uuid, p_start_date date, p_end_date date, p_client_id uuid DEFAULT NULL::uuid, p_project_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(total_ordinary_hours numeric, total_overtime_hours numeric, total_festive_hours numeric, total_night_hours numeric, total_hours numeric, total_billed_amount numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF auth.uid() IS NULL OR NOT (
      EXISTS (SELECT 1 FROM public.user_companies uc WHERE uc.auth_id=auth.uid() AND uc.company_id=p_company_id AND lower(uc.role::text) IN ('admin','superadmin'))
      OR EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.workers w ON w.id=ur.user_id WHERE w.auth_id=auth.uid() AND lower(ur.role::text)='superadmin')
    ) THEN RAISE EXCEPTION 'Administrative access required' USING ERRCODE='42501'; END IF;
    RETURN QUERY
    WITH report_hours AS (
        SELECT 
            r.project_id,
            COALESCE(r.ordinary_hours, 0) AS ord,
            COALESCE(r.overtime_hours, 0) AS ext,
            COALESCE(r.festive_hours, 0) AS fst,
            COALESCE(r.night_hours, 0) AS ngt,
            COALESCE(r.total_hours, 0) AS tot
        FROM public.reports r
        WHERE r.date >= p_start_date AND r.date <= p_end_date
        
        UNION ALL
        
        SELECT 
            r.project_id,
            COALESCE(rw.ordinary_hours, 0) AS ord,
            COALESCE(rw.overtime_hours, 0) AS ext,
            COALESCE(rw.festive_hours, 0) AS fst,
            COALESCE(rw.night_hours, 0) AS ngt,
            COALESCE(rw.hours, 0) AS tot
        FROM public.rapportini_workers rw
        JOIN public.reports r ON r.id = rw.rapportino_id
        WHERE r.date >= p_start_date AND r.date <= p_end_date
    )
    SELECT 
        COALESCE(SUM(h.ord), 0.00) AS total_ordinary_hours,
        COALESCE(SUM(h.ext), 0.00) AS total_overtime_hours,
        COALESCE(SUM(h.fst), 0.00) AS total_festive_hours,
        COALESCE(SUM(h.ngt), 0.00) AS total_night_hours,
        COALESCE(SUM(h.tot), 0.00) AS total_hours,
        COALESCE(SUM(h.tot * p.hourly_rate), 0.00) AS total_billed_amount
    FROM public.projects p
    INNER JOIN report_hours h ON h.project_id = p.id
    WHERE p.company_id = p_company_id
      AND (p_client_id IS NULL OR p.client_id = p_client_id)
      AND (p_project_id IS NULL OR p.id = p_project_id);
END;
$function$
;
REVOKE EXECUTE ON FUNCTION public.get_project_billing_summary(uuid,date,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_project_billing_summary(uuid,date,date) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.get_project_billing_summary(uuid,date,date,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_project_billing_summary(uuid,date,date,uuid,uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.get_project_billing_totals(uuid,date,date,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_project_billing_totals(uuid,date,date,uuid,uuid) TO authenticated;

