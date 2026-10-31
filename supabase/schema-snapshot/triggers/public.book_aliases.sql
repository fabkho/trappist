CREATE TRIGGER matching_cache_book_aliases_rows AFTER INSERT OR DELETE OR UPDATE ON book_aliases FOR EACH STATEMENT EXECUTE FUNCTION matching_cache_touch();

CREATE TRIGGER matching_cache_book_aliases_truncate AFTER TRUNCATE ON book_aliases FOR EACH STATEMENT EXECUTE FUNCTION matching_cache_touch();
