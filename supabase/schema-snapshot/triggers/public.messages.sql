CREATE TRIGGER messages_broadcast_new AFTER INSERT ON messages FOR EACH ROW EXECUTE FUNCTION messages_broadcast_new();

CREATE TRIGGER messages_broadcast_read AFTER UPDATE ON messages REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION messages_broadcast_read();

CREATE TRIGGER messages_media_trash_delete AFTER DELETE ON messages FOR EACH ROW WHEN (old.media_path IS NOT NULL) EXECUTE FUNCTION messages_media_trash();

CREATE TRIGGER messages_media_trash_update AFTER UPDATE OF media_path ON messages FOR EACH ROW WHEN (old.media_path IS NOT NULL AND new.media_path IS DISTINCT FROM old.media_path) EXECUTE FUNCTION messages_media_trash();

CREATE TRIGGER messages_push AFTER INSERT ON messages FOR EACH ROW EXECUTE FUNCTION messages_push();

CREATE TRIGGER messages_touch_conversation AFTER INSERT ON messages FOR EACH ROW EXECUTE FUNCTION messages_touch_conversation();
