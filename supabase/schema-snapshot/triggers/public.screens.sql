CREATE TRIGGER matching_cache_screens_rows AFTER INSERT OR DELETE ON screens FOR EACH STATEMENT EXECUTE FUNCTION matching_cache_touch();

CREATE TRIGGER matching_cache_screens_truncate AFTER TRUNCATE ON screens FOR EACH STATEMENT EXECUTE FUNCTION matching_cache_touch();

CREATE TRIGGER matching_cache_screens_update AFTER UPDATE ON screens FOR EACH ROW WHEN (old.profile_id IS DISTINCT FROM new.profile_id OR old."position" IS DISTINCT FROM new."position" OR old.title IS DISTINCT FROM new.title OR old.kind IS DISTINCT FROM new.kind OR old.tmdb_id IS DISTINCT FROM new.tmdb_id) EXECUTE FUNCTION matching_cache_touch();

CREATE TRIGGER screens_touch_updated_at BEFORE UPDATE ON screens FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
