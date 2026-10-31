CREATE TRIGGER feed_posts_broadcast AFTER INSERT ON feed_posts FOR EACH ROW EXECUTE FUNCTION feed_posts_broadcast();

CREATE TRIGGER feed_posts_edited BEFORE UPDATE OF body ON feed_posts FOR EACH ROW WHEN (old.body IS DISTINCT FROM new.body) EXECUTE FUNCTION feed_posts_edited();

CREATE TRIGGER feed_posts_push AFTER INSERT ON feed_posts FOR EACH ROW EXECUTE FUNCTION feed_posts_push();
