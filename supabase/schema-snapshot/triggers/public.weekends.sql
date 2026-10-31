CREATE TRIGGER matching_cache_weekends_rows AFTER INSERT OR DELETE ON weekends FOR EACH STATEMENT EXECUTE FUNCTION matching_cache_touch();

CREATE TRIGGER matching_cache_weekends_truncate AFTER TRUNCATE ON weekends FOR EACH STATEMENT EXECUTE FUNCTION matching_cache_touch();

CREATE TRIGGER matching_cache_weekends_update AFTER UPDATE ON weekends FOR EACH ROW WHEN (old.id IS DISTINCT FROM new.id OR old.title IS DISTINCT FROM new.title OR old.volume IS DISTINCT FROM new.volume OR old.starts_on IS DISTINCT FROM new.starts_on) EXECUTE FUNCTION matching_cache_touch();

CREATE TRIGGER weekends_touch_updated_at BEFORE UPDATE ON weekends FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TRIGGER weekends_volume_next BEFORE INSERT OR UPDATE OF volume, title ON weekends FOR EACH ROW EXECUTE FUNCTION weekends_volume_next();
