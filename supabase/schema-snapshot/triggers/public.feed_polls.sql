CREATE TRIGGER feed_polls_lock BEFORE UPDATE ON feed_polls FOR EACH ROW EXECUTE FUNCTION feed_polls_lock();
