CREATE TABLE releases (
  slug              TEXT PRIMARY KEY,
  kind              TEXT NOT NULL CHECK (kind IN ('song', 'film')),
  title             TEXT NOT NULL,
  description       TEXT NOT NULL,
  hashtags          TEXT NOT NULL DEFAULT '[]',
  credits           TEXT NOT NULL DEFAULT '[]',
  links             TEXT NOT NULL DEFAULT '[]',
  -- waiting: looking for the upload. review: found one that needs a yes. live: page is out.
  status            TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'review', 'live')),
  video             TEXT,
  candidate         TEXT,
  rejected_videos   TEXT NOT NULL DEFAULT '[]',
  theme             TEXT,
  telegram_state    TEXT NOT NULL DEFAULT 'none' CHECK (telegram_state IN ('none', 'queued', 'sending', 'sent', 'failed')),
  telegram_attempts INTEGER NOT NULL DEFAULT 0,
  telegram_error    TEXT,
  telegram_at       TEXT,
  created_at        TEXT NOT NULL,
  live_at           TEXT
);
CREATE INDEX releases_by_status ON releases (status, created_at);

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- How many times visitors without the passcode asked for ideas, per day.
CREATE TABLE visitor_usage (
  day   TEXT PRIMARY KEY,
  count INTEGER NOT NULL
);
