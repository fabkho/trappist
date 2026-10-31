CREATE TRIGGER message_reactions_broadcast AFTER INSERT OR DELETE OR UPDATE ON message_reactions FOR EACH ROW EXECUTE FUNCTION message_reactions_broadcast();

CREATE TRIGGER message_reactions_touch BEFORE UPDATE ON message_reactions FOR EACH ROW WHEN (old.emoji IS DISTINCT FROM new.emoji) EXECUTE FUNCTION message_reactions_touch();
