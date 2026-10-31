CREATE TRIGGER books_prepare BEFORE INSERT OR UPDATE ON books FOR EACH ROW EXECUTE FUNCTION books_prepare();

CREATE TRIGGER books_touch_updated_at BEFORE UPDATE ON books FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TRIGGER matching_cache_books_rows AFTER INSERT OR DELETE ON books FOR EACH STATEMENT EXECUTE FUNCTION matching_cache_touch();

CREATE TRIGGER matching_cache_books_truncate AFTER TRUNCATE ON books FOR EACH STATEMENT EXECUTE FUNCTION matching_cache_touch();

CREATE TRIGGER matching_cache_books_update AFTER UPDATE ON books FOR EACH ROW WHEN (old.profile_id IS DISTINCT FROM new.profile_id OR old.kind IS DISTINCT FROM new.kind OR old."position" IS DISTINCT FROM new."position" OR old.title IS DISTINCT FROM new.title OR old.author IS DISTINCT FROM new.author) EXECUTE FUNCTION matching_cache_touch();
