CREATE TRIGGER autobuy_authors_touch_updated_at BEFORE UPDATE ON autobuy_authors FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TRIGGER matching_cache_autobuy_rows AFTER INSERT OR DELETE ON autobuy_authors FOR EACH STATEMENT EXECUTE FUNCTION matching_cache_touch();

CREATE TRIGGER matching_cache_autobuy_truncate AFTER TRUNCATE ON autobuy_authors FOR EACH STATEMENT EXECUTE FUNCTION matching_cache_touch();

CREATE TRIGGER matching_cache_autobuy_update AFTER UPDATE ON autobuy_authors FOR EACH ROW WHEN (old.profile_id IS DISTINCT FROM new.profile_id OR old."position" IS DISTINCT FROM new."position" OR old.name IS DISTINCT FROM new.name OR old.ol_key IS DISTINCT FROM new.ol_key) EXECUTE FUNCTION matching_cache_touch();
