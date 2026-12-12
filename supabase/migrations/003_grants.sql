-- =============================================================================
-- 003_grants.sql
-- Ensure service_role and authenticated roles have explicit table/function grants.
-- Run this in Supabase SQL Editor if you see "permission denied for table ...".
-- =============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT ALL ON TABLE public.documents TO service_role;
GRANT ALL ON TABLE public.document_versions TO service_role;
GRANT ALL ON TABLE public.document_chunks TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.documents TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.document_versions TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.document_chunks TO authenticated;

GRANT EXECUTE ON FUNCTION public.match_document_chunks(VECTOR(1536), FLOAT, INT, UUID) TO authenticated, service_role;
