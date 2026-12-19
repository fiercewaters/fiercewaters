-- Messages sent with the contact form. Only the site owner reads them, on the private /admin page.
CREATE TABLE IF NOT EXISTS contact (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  at       INTEGER NOT NULL,                 -- when it was sent, ms since 1970 UTC
  page     TEXT    NOT NULL DEFAULT '',      -- which location page it was sent from ('' for the front page)
  name     TEXT    NOT NULL DEFAULT '',      -- optional
  reply_to TEXT    NOT NULL DEFAULT '',      -- optional address to answer, as the sender typed it
  message  TEXT    NOT NULL,                 -- at most 2000 characters
  ip_hash  TEXT    NOT NULL                  -- salted hash of the connection for the day; only used for limits
);
CREATE INDEX IF NOT EXISTS contact_ip ON contact (ip_hash, at);
