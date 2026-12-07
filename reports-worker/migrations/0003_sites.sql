-- Reports now belong to a location (site). Every report so far is from Brentwood Bay.
-- SQLite can't change a primary key in place, so the table is rebuilt with the site in the key.
CREATE TABLE reports_v2 (
  site     TEXT    NOT NULL DEFAULT 'brentwood-bay',  -- which forecast page the report was sent from
  night    TEXT    NOT NULL,
  client   TEXT    NOT NULL,
  score    INTEGER NOT NULL CHECK (score BETWEEN 0 AND 5),
  location TEXT    NOT NULL CHECK (location IN ('dock', 'inlet', 'away')),  -- main viewing spot / elsewhere on the water / somewhere else
  at       INTEGER NOT NULL,
  text     TEXT    NOT NULL DEFAULT '',
  verdict  TEXT,
  reason   TEXT,
  ip_hash  TEXT    NOT NULL,
  PRIMARY KEY (site, night, client)
);
INSERT INTO reports_v2 (site, night, client, score, location, at, text, verdict, reason, ip_hash)
  SELECT 'brentwood-bay', night, client, score, location, at, text, verdict, reason, ip_hash FROM reports;
DROP TABLE reports;
ALTER TABLE reports_v2 RENAME TO reports;
CREATE INDEX IF NOT EXISTS reports_night_ip ON reports (night, ip_hash);
