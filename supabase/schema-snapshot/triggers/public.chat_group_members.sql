CREATE TRIGGER chat_group_members_added_push AFTER INSERT ON chat_group_members REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION chat_group_members_added_push();

CREATE TRIGGER chat_group_members_back_push AFTER UPDATE OF left_at ON chat_group_members FOR EACH ROW WHEN (old.left_at IS NOT NULL AND new.left_at IS NULL AND new.added_by IS NOT NULL) EXECUTE FUNCTION chat_group_members_back_push();
