-- Run only against the synthetic Jobs-Report-2-Test baseline, as a database owner.
-- Rollback leaves no synthetic project behind; this does not test RLS.
BEGIN;
DO $$
DECLARE c uuid := '11111111-1111-4111-8111-111111111111'; p uuid; result jsonb;
BEGIN
 result := public.save_project_with_compensations(NULL, jsonb_build_object('company_id',c,'title','Progetto fittizio','description','Descrizione originale','checklist','[{"id":"a","text":"Pulire pavimento","done":false},{"id":"b","text":"Pulire vetri","done":false}]'::jsonb), NULL);
 p := (result->>'id')::uuid;
 IF jsonb_array_length(result->'checklist') <> 2 THEN RAISE EXCEPTION 'Creazione checklist non riuscita'; END IF;
 result := public.save_project_with_compensations(p, jsonb_build_object('company_id',c,'checklist','[{"id":"a","text":"Pulire pavimento","done":true}]'::jsonb), NULL);
 IF result->>'description' <> 'Descrizione originale' OR result->'checklist'->0->>'done' <> 'true' OR jsonb_array_length(result->'checklist') <> 1 THEN RAISE EXCEPTION 'Aggiornamento checklist non riuscito'; END IF;
 BEGIN
  PERFORM public.save_project_with_compensations(p, jsonb_build_object('company_id',c,'checklist','{}'::jsonb), NULL);
  RAISE EXCEPTION 'Checklist non valida accettata';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 IF NOT EXISTS (SELECT 1 FROM public.projects WHERE id=p AND description='Descrizione originale' AND checklist->0->>'done'='true') THEN RAISE EXCEPTION 'Rilettura non riuscita'; END IF;
 RAISE NOTICE 'PASS: creazione, modifica, spunta, rimozione, conservazione descrizione, vincolo e rilettura';
END $$;
ROLLBACK;
