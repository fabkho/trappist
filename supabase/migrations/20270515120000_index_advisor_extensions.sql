-- The two extensions Supabase's Index Advisor (dashboard, „Advisors“ → „Query performance“) needs,
-- enabled from the dashboard in production and unrecorded by any migration until now. The local
-- image ships both (hypopg 1.4.1, index_advisor 0.2.0), so the schema snapshot can hold them.
--
-- Neither is used by the app: hypopg only adds hypothetical indexes, index_advisor reads them.
-- `extensions` is the schema the dashboard and the extension docs put them in.

create extension if not exists hypopg with schema extensions;
create extension if not exists index_advisor with schema extensions;
