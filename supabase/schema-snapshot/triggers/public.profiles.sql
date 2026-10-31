CREATE TRIGGER matching_cache_profiles_rows AFTER INSERT OR DELETE ON profiles FOR EACH STATEMENT EXECUTE FUNCTION matching_cache_touch();

CREATE TRIGGER matching_cache_profiles_truncate AFTER TRUNCATE ON profiles FOR EACH STATEMENT EXECUTE FUNCTION matching_cache_touch();

CREATE TRIGGER matching_cache_profiles_update AFTER UPDATE ON profiles FOR EACH ROW WHEN (old.completed_at IS DISTINCT FROM new.completed_at OR old.city IS DISTINCT FROM new.city OR old.lat IS DISTINCT FROM new.lat OR old.lng IS DISTINCT FROM new.lng OR old.city2 IS DISTINCT FROM new.city2 OR old.lat2 IS DISTINCT FROM new.lat2 OR old.lng2 IS DISTINCT FROM new.lng2 OR old.genres IS DISTINCT FROM new.genres OR old.genre_other IS DISTINCT FROM new.genre_other OR old.hobbies IS DISTINCT FROM new.hobbies OR old.hobby_other IS DISTINCT FROM new.hobby_other OR old.drinks IS DISTINCT FROM new.drinks OR old.drink_other IS DISTINCT FROM new.drink_other OR old.emojis IS DISTINCT FROM new.emojis OR old.reading_language IS DISTINCT FROM new.reading_language) EXECUTE FUNCTION matching_cache_touch();

CREATE TRIGGER profiles_before_delete BEFORE DELETE ON profiles FOR EACH ROW EXECUTE FUNCTION profiles_before_delete();

CREATE TRIGGER profiles_prepare BEFORE INSERT OR UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION profiles_prepare();

CREATE TRIGGER profiles_qq_options_known BEFORE INSERT OR UPDATE OF genres, drinks, hobbies ON profiles FOR EACH ROW EXECUTE FUNCTION profiles_options_known();

CREATE TRIGGER profiles_screens_from_legacy_insert AFTER INSERT ON profiles FOR EACH ROW WHEN (new.top_screens IS NOT NULL) EXECUTE FUNCTION profiles_screens_from_legacy();

CREATE TRIGGER profiles_screens_from_legacy_update AFTER UPDATE OF top_screens ON profiles FOR EACH ROW WHEN (old.top_screens IS DISTINCT FROM new.top_screens) EXECUTE FUNCTION profiles_screens_from_legacy();

CREATE TRIGGER profiles_touch_updated_at BEFORE UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TRIGGER profiles_zz_keep_minimum BEFORE UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION profiles_keep_minimum();
