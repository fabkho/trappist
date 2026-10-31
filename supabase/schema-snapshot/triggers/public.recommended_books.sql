CREATE TRIGGER recommended_books_touch_updated_at BEFORE UPDATE ON recommended_books FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
