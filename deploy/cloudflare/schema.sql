-- Additive and idempotent. No subscriber, waitlist or feedback tables touched.
CREATE TABLE IF NOT EXISTS diagnostics_daily (
  day TEXT NOT NULL,
  version TEXT NOT NULL,
  os TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('usage','crash')),
  signature TEXT NOT NULL,
  total INTEGER NOT NULL CHECK (total > 0),
  PRIMARY KEY (day, version, os, kind, signature)
) STRICT, WITHOUT ROWID;
