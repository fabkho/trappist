CREATE TRIGGER connections_broadcast_inbox AFTER INSERT OR DELETE OR UPDATE ON connections FOR EACH ROW EXECUTE FUNCTION connections_broadcast_inbox();

CREATE TRIGGER connections_open_conversation AFTER INSERT OR UPDATE OF status ON connections FOR EACH ROW WHEN (new.status = 'accepted'::text) EXECUTE FUNCTION connections_open_conversation();

CREATE TRIGGER connections_push AFTER INSERT OR UPDATE ON connections FOR EACH ROW EXECUTE FUNCTION connections_push();
