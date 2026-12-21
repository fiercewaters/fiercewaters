-- The site owner can mark a report as false from the private /admin page. It stays in the history
-- (and can be restored) but no longer appears on the public pages or counts toward the forecast.
ALTER TABLE reports ADD COLUMN removed INTEGER NOT NULL DEFAULT 0;
