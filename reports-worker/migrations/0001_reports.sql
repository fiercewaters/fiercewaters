-- One row per visitor per night. Sending again the same night replaces the row.
CREATE TABLE IF NOT EXISTS reports (
  night    TEXT    NOT NULL,                 -- the evening the report belongs to, YYYY-MM-DD (reports before noon count for the night before)
  client   TEXT    NOT NULL,                 -- random id the visitor's browser made up; not linked to a person
  score    INTEGER NOT NULL CHECK (score BETWEEN 0 AND 5),
  location TEXT    NOT NULL CHECK (location IN ('dock', 'inlet', 'away')),
  at       INTEGER NOT NULL,                 -- when it was sent, milliseconds since 1970 (UTC)
  text     TEXT    NOT NULL DEFAULT '',      -- optional description, at most 280 characters
  verdict  TEXT,                             -- plausible / unclear / implausible / abusive, or NULL when there's no description
  reason   TEXT,
  ip_hash  TEXT    NOT NULL,                 -- salted hash of the connection, changes every night; only used for rate limits
  PRIMARY KEY (night, client)
);
CREATE INDEX IF NOT EXISTS reports_night_ip ON reports (night, ip_hash);
