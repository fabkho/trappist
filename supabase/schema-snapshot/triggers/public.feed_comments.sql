CREATE TRIGGER feed_comments_broadcast AFTER INSERT ON feed_comments FOR EACH ROW EXECUTE FUNCTION feed_comments_broadcast();

CREATE TRIGGER feed_comments_edited BEFORE UPDATE OF body ON feed_comments FOR EACH ROW WHEN (old.body IS DISTINCT FROM new.body AND old.deleted_at IS NULL AND new.deleted_at IS NULL AND (new.body IS NOT NULL OR new.media_url IS NOT NULL)) EXECUTE FUNCTION feed_comments_edited();

CREATE TRIGGER feed_comments_one_level BEFORE INSERT OR UPDATE OF parent_id, post_id, reply_to_id ON feed_comments FOR EACH ROW EXECUTE FUNCTION feed_comments_one_level();

CREATE TRIGGER feed_comments_push AFTER INSERT ON feed_comments FOR EACH ROW EXECUTE FUNCTION feed_comments_push();
