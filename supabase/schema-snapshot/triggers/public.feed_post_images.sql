CREATE TRIGGER feed_post_images_trash AFTER DELETE ON feed_post_images FOR EACH ROW EXECUTE FUNCTION feed_post_images_trash();
