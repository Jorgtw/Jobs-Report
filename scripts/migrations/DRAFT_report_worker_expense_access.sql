-- DRAFT ONLY: validate against the complete deployed policy inventory before use.
-- Adds a narrowly scoped worker expense INSERT and prevents author spoofing.
-- Existing billing and subscription restrictions continue to apply.
BEGIN;

-- Direct table writes must not link a report to another company's project.
CREATE POLICY jr2_report_project_company_guard ON public.reports
AS RESTRICTIVE FOR ALL TO authenticated
USING (true)
WITH CHECK (EXISTS (SELECT 1 FROM public.projects p
  WHERE p.id = reports.project_id AND p.company_id = reports.company_id));

CREATE POLICY jr2_report_insert_author_guard ON public.reports
AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (
  public.is_super_admin()
  OR EXISTS (SELECT 1 FROM public.user_companies uc
    WHERE uc.auth_id = auth.uid() AND uc.company_id = reports.company_id
      AND uc.role IN ('admin', 'supervisor'))
  OR EXISTS (SELECT 1 FROM public.workers w
    JOIN public.user_companies uc ON uc.auth_id = w.auth_id AND uc.company_id = w.company_id
    WHERE w.id = reports.created_by AND w.auth_id = auth.uid()
      AND w.company_id = reports.company_id)
);

-- The author guard is meaningful only if workers cannot later change authors.
CREATE POLICY jr2_report_update_manager_guard ON public.reports
AS RESTRICTIVE FOR UPDATE TO authenticated
USING (
  public.is_super_admin() OR EXISTS (SELECT 1 FROM public.user_companies uc
    WHERE uc.auth_id = auth.uid() AND uc.company_id = reports.company_id
      AND uc.role IN ('admin', 'supervisor'))
)
WITH CHECK (
  public.is_super_admin() OR EXISTS (SELECT 1 FROM public.user_companies uc
    WHERE uc.auth_id = auth.uid() AND uc.company_id = reports.company_id
      AND uc.role IN ('admin', 'supervisor'))
);

CREATE POLICY jr2_expense_insert_own_report ON public.rapportini_expenses
AS PERMISSIVE FOR INSERT TO authenticated
WITH CHECK (EXISTS (
  SELECT 1 FROM public.reports r
  JOIN public.workers w ON w.id = r.created_by AND w.company_id = r.company_id
  JOIN public.user_companies uc ON uc.auth_id = w.auth_id AND uc.company_id = w.company_id
  WHERE r.id = rapportini_expenses.rapportino_id
    AND r.company_id = rapportini_expenses.company_id
    AND w.auth_id = auth.uid()
    AND (rapportini_expenses.created_by IS NULL OR rapportini_expenses.created_by = w.id)
    AND (rapportini_expenses.worker_id IS NULL OR rapportini_expenses.worker_id = w.id)
));

-- This restrictive guard also applies to the pre-existing manager policies.
CREATE POLICY jr2_expense_parent_company_guard ON public.rapportini_expenses
AS RESTRICTIVE FOR ALL TO authenticated
USING (true)
WITH CHECK (EXISTS (SELECT 1 FROM public.reports r
  WHERE r.id = rapportini_expenses.rapportino_id
    AND r.company_id = rapportini_expenses.company_id));
COMMIT;

