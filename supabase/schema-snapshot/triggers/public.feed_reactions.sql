CREATE TRIGGER feed_reactions_push AFTER INSERT ON feed_reactions FOR EACH ROW EXECUTE FUNCTION feed_reactions_push();

CREATE TRIGGER feed_reactions_touch BEFORE UPDATE ON feed_reactions FOR EACH ROW WHEN (old.emoji IS DISTINCT FROM new.emoji) EXECUTE FUNCTION feed_reactions_touch();
