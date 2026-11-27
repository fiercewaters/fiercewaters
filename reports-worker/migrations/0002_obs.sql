-- Hourly averages of live measurements from Ocean Networks Canada, kept for 30 days.
CREATE TABLE IF NOT EXISTS obs (
  series TEXT    NOT NULL,   -- wind (inlet float, m/s), chl (ferry, ug/L), ferry_t (ferry, deg C), ferry_s (ferry, psu)
  t      INTEGER NOT NULL,   -- start of the hour, ms since 1970 UTC
  v      REAL    NOT NULL,
  PRIMARY KEY (series, t)
);
