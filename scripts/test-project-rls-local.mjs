import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const modulePath = process.env.PGLITE_MODULE || path.resolve('scratch/db-test/node_modules/@electric-sql/pglite/dist/index.js');
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    GRANT USAGE ON SCHEMA public,auth TO authenticated;
    CREATE TABLE public.companies(id uuid PRIMARY KEY,name text);
    CREATE TABLE public.user_companies(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),auth_id uuid NOT NULL REFERENCES auth.users(id),company_id uuid REFERENCES public.companies(id),role text NOT NULL,created_at timestamptz DEFAULT now(),user_id uuid,UNIQUE(auth_id,company_id));
    CREATE TABLE public.workers(id uuid PRIMARY KEY,auth_id uuid REFERENCES auth.users(id),company_id uuid REFERENCES public.companies(id),name text);
    CREATE FUNCTION public.is_super_admin() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
    CREATE TABLE public.projects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),company_id uuid NOT NULL,client_id uuid,title text,description text,site_address text,contact_person text,phone text,internal_note text,status text,economic_type text,hourly_sale_price numeric,total_amount numeric,is_internal boolean,assigned_worker_ids uuid[],created_at timestamptz DEFAULT now());
    CREATE TABLE public.project_worker_compensations(project_id uuid NOT NULL REFERENCES public.projects(id),worker_id uuid NOT NULL,method text,unit_rate numeric,unit_name text,fixed_amount numeric,PRIMARY KEY(project_id,worker_id));
    ALTER TABLE public.user_companies ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.workers ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.project_worker_compensations ENABLE ROW LEVEL SECURITY;
  `);
  for (const file of [
    'supabase_migration_v2_project_checklist.sql',
    'supabase_migration_v2_project_contacts.sql',
    'supabase_migration_v2_project_hourly_rate.sql',
    'scripts/test-project-permissions-synthetic.sql'
  ]) await db.exec(fs.readFileSync(file, 'utf8'));
  const result = await db.query("SELECT count(*)::int AS count FROM pg_policies WHERE schemaname='public' AND policyname LIKE 'temp_%'");
  if (result.rows[0].count !== 0) throw new Error('Temporary policies were not rolled back');
  console.log('PASS synthetic project policies: admin, worker, direct update, tenant isolation and rollback');
} finally {
  await db.close();
}
