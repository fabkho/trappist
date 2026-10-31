CREATE TRIGGER profile_options_keep_key BEFORE UPDATE ON profile_options FOR EACH ROW EXECUTE FUNCTION profile_options_keep_key();
