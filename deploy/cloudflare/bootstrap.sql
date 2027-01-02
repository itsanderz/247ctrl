-- For offline tests or a NEW, EMPTY database only. Never replay on production.
CREATE TABLE waitlist (
  email TEXT PRIMARY KEY NOT NULL,
  created INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;
CREATE TABLE notices (
  email TEXT PRIMARY KEY NOT NULL REFERENCES waitlist(email) ON DELETE CASCADE,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;
CREATE TRIGGER queue_waitlist AFTER INSERT ON waitlist
BEGIN
  INSERT INTO notices(email) VALUES (new.email);
END;
CREATE TABLE feedback (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  created INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;
CREATE TABLE news_subscribers (
  id TEXT PRIMARY KEY NOT NULL, email TEXT NOT NULL UNIQUE,
  requested INTEGER NOT NULL, confirmed INTEGER, notice TEXT NOT NULL,
  confirm_hash TEXT NOT NULL, leave_hash TEXT NOT NULL,
  platform TEXT, content TEXT, viewers TEXT, notified INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0, retry_at INTEGER NOT NULL DEFAULT 0
) STRICT;
