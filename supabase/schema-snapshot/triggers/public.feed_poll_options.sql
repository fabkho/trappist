CREATE TRIGGER feed_poll_options_lock BEFORE INSERT OR DELETE OR UPDATE ON feed_poll_options FOR EACH ROW EXECUTE FUNCTION feed_poll_options_lock();
