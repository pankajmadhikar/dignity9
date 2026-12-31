BEGIN;

ALTER TABLE public."DoctorSignature" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."PrescriptionSignature" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."DoctorSignature", public."PrescriptionSignature" FROM PUBLIC;

DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format(
        'REVOKE ALL ON TABLE public."DoctorSignature", public."PrescriptionSignature" FROM %I',
        api_role
      );
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dignity9_stage_api') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."DoctorSignature" TO dignity9_stage_api;
    GRANT SELECT, INSERT ON TABLE public."PrescriptionSignature" TO dignity9_stage_api;
    -- Express authenticates the doctor and scopes these writes to their account and visit.
    CREATE POLICY doctor_signature_staging_api ON public."DoctorSignature"
      FOR ALL TO dignity9_stage_api USING (true) WITH CHECK (true);
    CREATE POLICY prescription_signature_staging_read ON public."PrescriptionSignature"
      FOR SELECT TO dignity9_stage_api USING (true);
    CREATE POLICY prescription_signature_staging_insert ON public."PrescriptionSignature"
      FOR INSERT TO dignity9_stage_api WITH CHECK (true);
  END IF;
END $$;

COMMIT;
