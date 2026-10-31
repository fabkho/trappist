CREATE TRIGGER accounts_forbid_host_change BEFORE UPDATE ON accounts FOR EACH ROW EXECUTE FUNCTION forbid_host_change();

CREATE TRIGGER accounts_forbid_role_escalation BEFORE UPDATE ON accounts FOR EACH ROW EXECUTE FUNCTION forbid_role_self_escalation();

CREATE TRIGGER matching_cache_accounts_rows AFTER INSERT OR DELETE ON accounts FOR EACH STATEMENT EXECUTE FUNCTION matching_cache_touch();

CREATE TRIGGER matching_cache_accounts_truncate AFTER TRUNCATE ON accounts FOR EACH STATEMENT EXECUTE FUNCTION matching_cache_touch();

CREATE TRIGGER matching_cache_accounts_update AFTER UPDATE ON accounts FOR EACH ROW WHEN (old.banned_at IS DISTINCT FROM new.banned_at OR old.hidden IS DISTINCT FROM new.hidden) EXECUTE FUNCTION matching_cache_touch();
