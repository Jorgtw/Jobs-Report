import fs from 'node:fs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
const {PGlite}=await import(pathToFileURL(process.env.PGLITE_MODULE || path.resolve('scratch/db-test/node_modules/@electric-sql/pglite/dist/index.js')).href);
const pg=new PGlite();const id=n=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;let checks=0;
const ok=(a,b)=>{assert.deepEqual(a,b);checks++};
try {
await pg.exec(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
CREATE TABLE projects(id uuid PRIMARY KEY,company_id uuid);
CREATE TABLE workers(id uuid PRIMARY KEY,company_id uuid,auth_id uuid);
CREATE TABLE subcontractors(id uuid PRIMARY KEY,company_id uuid);
CREATE TABLE reports(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),company_id uuid NOT NULL,project_id uuid,created_by uuid,date date,start_time time,end_time time,break_hours numeric,total_hours numeric,completed_quantity numeric,manual_total_hours numeric,description text,"Notes" text,travel_notes text,activity_type text,ordinary_hours numeric,overtime_hours numeric,festive_hours numeric,night_hours numeric,invoice_status text,created_at timestamptz DEFAULT now(),schedule_id uuid,schedule_date date);
CREATE TABLE rapportini_expenses(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),company_id uuid,rapportino_id uuid REFERENCES reports(id),worker_id uuid,created_by uuid,type text,description text,amount numeric CHECK(amount>=0),km numeric,category text,vat_rate numeric,is_billable boolean,billable_amount numeric);
CREATE TABLE rapportini_workers(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),rapportino_id uuid REFERENCES reports(id),worker_id uuid,"startTime" timestamptz,"endTime" timestamptz,"breakHours" numeric,hours numeric CHECK(hours>=0),completed_quantity numeric,manual_total_hours numeric,ordinary_hours numeric,overtime_hours numeric,festive_hours numeric,night_hours numeric,hourly_rate numeric,total_cost numeric,person_name text,person_role text,membership_type text,subcontractor_id uuid,is_manual_override boolean);
GRANT USAGE ON SCHEMA public,auth TO authenticated; GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON reports TO authenticated USING(company_id=nullif(current_setting('test.company',true),'')::uuid);
ALTER TABLE rapportini_expenses ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON rapportini_expenses TO authenticated USING(EXISTS(SELECT 1 FROM reports r WHERE r.id=rapportino_id));
ALTER TABLE rapportini_workers ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON rapportini_workers TO authenticated USING(EXISTS(SELECT 1 FROM reports r WHERE r.id=rapportino_id));
`);
await pg.exec(fs.readFileSync('scripts/migrations/20261108_save_report_atomic.sql','utf8'));
await pg.exec(fs.readFileSync('scripts/migrations/DRAFT_report_completed_activities.sql','utf8'));
await pg.query('INSERT INTO projects VALUES ($1,$2),($3,$4)',[id(10),id(1),id(20),id(2)]);
await pg.query('INSERT INTO workers VALUES ($1,$2,$3),($4,$5,$6)',[id(11),id(1),id(111),id(21),id(2),id(121)]);
await pg.exec(`SET ROLE authenticated; SET test.uid='${id(11)}'; SET test.company='${id(1)}';`);
const call=async(r,p,e=null,w=null,c=id(1))=>(await pg.query('SELECT save_report_atomic($1,$2,$3,$4,$5) AS saved',[r,c,p,e,w])).rows[0].saved;
const payload={company_id:id(1),project_id:id(10),created_by:id(11),date:'2026-11-08',description:'original',completed_activities:[{id:'a',text:'Pulire pavimento'}],total_hours:8,ordinary_hours:8};
let saved=await call(null,payload,[{amount:12.4,type:'CANTIERE'}],[{worker_id:id(11),hours:4}]);const rid=saved.id;
ok(saved.completed_activities,[{id:'a',text:'Pulire pavimento'}]);
ok(saved.expenses[0].amount,12.4);ok(saved.additionalWorkers[0].hours,4);
const snapshot=async()=>({r:(await pg.query('SELECT * FROM reports WHERE id=$1',[rid])).rows,e:(await pg.query('SELECT * FROM rapportini_expenses WHERE rapportino_id=$1',[rid])).rows,w:(await pg.query('SELECT * FROM rapportini_workers WHERE rapportino_id=$1',[rid])).rows});
let before=await snapshot();await assert.rejects(call(rid,{...payload,description:'must roll back'},[{amount:-1}],[]));checks++;ok(await snapshot(),before);
await assert.rejects(call(rid,{...payload,description:'must roll back'},[{amount:99}],[{worker_id:id(11),hours:-1}]));checks++;ok(await snapshot(),before);
const countBefore=(await pg.query('SELECT count(*) n FROM reports')).rows[0].n;await assert.rejects(call(null,payload,[{amount:-1}],[]));checks++;ok((await pg.query('SELECT count(*) n FROM reports')).rows[0].n,countBefore);
saved=await call(rid,{...payload,description:'updated'},[{amount:30,rapportino_id:id(999),company_id:id(2)}],[{worker_id:id(11),hours:5}]);ok(saved.description,'updated');ok(saved.expenses.length,1);ok(saved.expenses[0].amount,30);ok(saved.expenses[0].rapportino_id,rid);ok(saved.expenses[0].company_id,id(1));ok(saved.additionalWorkers[0].hours,5);
saved=await call(rid,{description:'keep children'});ok(saved.expenses[0].amount,30);ok(saved.additionalWorkers.length,1);ok(saved.completed_activities,[{id:'a',text:'Pulire pavimento'}]);
before=await snapshot();await assert.rejects(call(rid,{description:'must roll back',completed_activities:{bad:true}}));checks++;ok(await snapshot(),before);
before=await snapshot();await assert.rejects(call(rid,{project_id:id(20)}));checks++;await assert.rejects(call(rid,payload,[],[{worker_id:id(21),hours:1}]));checks++;ok(await snapshot(),before);
await assert.rejects(call(rid,payload,null,null,id(2)));checks++;
await pg.exec(`SET test.company='${id(2)}';`);await assert.rejects(call(rid,payload));checks++;
await pg.exec(`SET test.company='${id(1)}'; SET test.uid='';`);await assert.rejects(call(rid,payload));checks++;
await pg.exec(`SET test.uid='${id(11)}';`);saved=await call(rid,{},[],[]);ok(saved.expenses.length,0);ok(saved.additionalWorkers.length,0);
// Reproduce a representative mismatch: the worker can create a report, but
// an additional restrictive policy prevents them from inserting its expenses.
await pg.exec(`RESET ROLE;
  CREATE POLICY test_expense_role_restriction ON rapportini_expenses AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (current_setting('test.role',true) IN ('admin','supervisor'));
  SET ROLE authenticated; SET test.role='worker';`);
const beforeRestricted=(await pg.query('SELECT count(*) n FROM reports')).rows[0].n;
await assert.rejects(call(null,payload,[{amount:10,type:'CANTIERE'}],[]));checks++;
ok((await pg.query('SELECT count(*) n FROM reports')).rows[0].n,beforeRestricted);
await pg.exec(`SET test.role='admin';`);
const adminReport=await call(null,payload,[{amount:10,type:'CANTIERE'}],[]);
ok(adminReport.expenses[0].amount,10);
// Test a candidate using distinct worker and authentication identifiers.
// This synthetic policy is not a migration or a production-ready rule.
await pg.exec(`RESET ROLE;
  DROP POLICY test_expense_role_restriction ON rapportini_expenses;
  CREATE POLICY test_report_author ON reports AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (current_setting('test.role',true) IN ('admin','supervisor') OR EXISTS (
    SELECT 1 FROM workers w WHERE w.id=reports.created_by AND w.company_id=reports.company_id AND w.auth_id=auth.uid()
  ));
  CREATE POLICY test_expense_role_restriction ON rapportini_expenses AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (current_setting('test.role',true) IN ('admin','supervisor') OR EXISTS (
    SELECT 1 FROM reports r JOIN workers w ON w.id=r.created_by AND w.company_id=r.company_id
    WHERE r.id=rapportini_expenses.rapportino_id AND r.company_id=rapportini_expenses.company_id AND w.auth_id=auth.uid()
  ));
  SET ROLE authenticated; SET test.role='worker'; SET test.uid='${id(111)}';`);
const workerReport=await call(null,payload,[{amount:4,type:'CANTIERE'}],[]);
ok(workerReport.expenses[0].amount,4);
await assert.rejects(call(null,{...payload,created_by:id(21)},[],[]));checks++;
await pg.exec(`SET test.uid='${id(12)}';`);
await assert.rejects(pg.query('INSERT INTO rapportini_expenses(company_id,rapportino_id,amount) VALUES($1,$2,$3)',[id(1),workerReport.id,4]));checks++;
await pg.exec(`SET test.uid='${id(11)}';`);
console.log(`PASS ${checks} PostgreSQL checks: rollback, creation, update, preservation, removal, RLS, tenant references, authentication.`);
} finally {await pg.close()}

