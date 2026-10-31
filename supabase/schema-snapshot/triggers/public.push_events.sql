CREATE TRIGGER push_events_dispatch AFTER INSERT ON push_events REFERENCING NEW TABLE AS new_events FOR EACH STATEMENT EXECUTE FUNCTION push_events_dispatch();
