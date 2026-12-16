-- Synthetic baseline for Jobs-Report-2-Test only. Not a reconstruction of production.
BEGIN;
CREATE TABLE public.user_companies (auth_id uuid, company_id uuid, role text);
CREATE FUNCTION public.is_super_admin() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE TABLE public.projects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL, client_id uuid, title text, description text, site_address text, contact_person text, phone text, internal_note text, status text, economic_type text, hourly_sale_price numeric, total_amount numeric, is_internal boolean, assigned_worker_ids uuid[], created_at timestamptz DEFAULT now());
CREATE TABLE public.project_worker_compensations (project_id uuid NOT NULL REFERENCES public.projects(id), worker_id uuid NOT NULL, method text, unit_rate numeric, unit_name text, fixed_amount numeric, PRIMARY KEY(project_id,worker_id));
ALTER TABLE public.user_companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_worker_compensations ENABLE ROW LEVEL SECURITY;
COMMIT;
