-- Draft only: install alongside the reviewed jr2-push-once production function.
-- Do not create the message trigger until that function is deployed and tested.
CREATE SCHEMA jr2_push_release_private;
REVOKE ALL ON SCHEMA jr2_push_release_private FROM PUBLIC, anon, authenticated;
CREATE TABLE jr2_push_release_private.jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 message_id uuid NOT NULL REFERENCES public.internal_communications(id) ON DELETE CASCADE,
 token_hash bytea NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 claimed_at timestamptz,
 request_id bigint
);
REVOKE ALL ON jr2_push_release_private.jobs FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.jr2_claim_push_job(p_job_id uuid,p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF p_token IS NULL OR length(p_token)<>64 THEN RETURN NULL; END IF;
 UPDATE jr2_push_release_private.jobs j SET claimed_at=now()
 WHERE j.id=p_job_id AND j.claimed_at IS NULL AND j.created_at > now()-interval '5 minutes'
   AND j.token_hash=extensions.digest(p_token,'sha256')
 RETURNING (SELECT to_jsonb(m) FROM public.internal_communications m WHERE m.id=j.message_id) INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.jr2_claim_push_job(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.jr2_claim_push_job(uuid,text) TO service_role;
CREATE FUNCTION jr2_push_release_private.schedule_message()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE token text; jobid uuid; req bigint;
BEGIN
 IF TG_OP <> 'INSERT' OR TG_TABLE_SCHEMA <> 'public' OR TG_TABLE_NAME <> 'internal_communications' THEN RAISE EXCEPTION 'Invalid trigger'; END IF;
 token:=encode(extensions.gen_random_bytes(32),'hex');
 INSERT INTO jr2_push_release_private.jobs(message_id,token_hash) VALUES(NEW.id,extensions.digest(token,'sha256')) RETURNING id INTO jobid;
 req:=net.http_post(url:='https://gqetgbqlxljhhcaggoke.supabase.co/functions/v1/jr2-push-once',headers:='{"Content-Type":"application/json"}'::jsonb,body:=jsonb_build_object('id',jobid,'token',token));
 UPDATE jr2_push_release_private.jobs SET request_id=req WHERE id=jobid;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION jr2_push_release_private.schedule_message() FROM PUBLIC,anon,authenticated;
