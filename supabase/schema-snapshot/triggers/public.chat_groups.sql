CREATE TRIGGER chat_groups_call_gone AFTER UPDATE OF source_post_id ON chat_groups FOR EACH ROW WHEN (old.source_post_id IS NOT NULL AND new.source_post_id IS NULL) EXECUTE FUNCTION chat_groups_call_gone();

CREATE TRIGGER chat_groups_photo_trash AFTER DELETE OR UPDATE OF photo_path ON chat_groups FOR EACH ROW EXECUTE FUNCTION chat_groups_photo_trash();
