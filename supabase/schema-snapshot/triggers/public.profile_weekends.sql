CREATE TRIGGER matching_cache_profile_weekends_rows AFTER INSERT OR DELETE OR UPDATE ON profile_weekends FOR EACH STATEMENT EXECUTE FUNCTION matching_cache_touch();

CREATE TRIGGER matching_cache_profile_weekends_truncate AFTER TRUNCATE ON profile_weekends FOR EACH STATEMENT EXECUTE FUNCTION matching_cache_touch();
