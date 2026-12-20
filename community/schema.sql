-- Pond Weather community board (SL-006). Cloudflare D1 (SQLite).
-- No email address, real name or provider account ID is stored: only a keyed hash of the provider's account ID.

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,   -- never re-used
  name TEXT NOT NULL,                 -- display name the person chose
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS identities (
  provider TEXT NOT NULL,             -- google | microsoft | discord | facebook
  subject TEXT NOT NULL,              -- HMAC-SHA256(HASH_KEY, provider:account id), hex
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (provider, subject)
);
CREATE INDEX IF NOT EXISTS identities_user ON identities(user_id);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,             -- HMAC of the cookie value, never the value itself
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS oauth_states (
  state TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  verifier TEXT NOT NULL,
  link_user INTEGER,                  -- set when a signed-in person adds another sign-in
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ideas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,  -- NULL for Smart Lama's own ideas
  author TEXT,                        -- the name shown, fixed when the owner approves the idea
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  images TEXT,                        -- JSON list of {src, alt} for Smart Lama's own ideas
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
  reason TEXT,                        -- why a rejected or hidden idea isn't shown: rules | duplicate | topic
  created_at INTEGER NOT NULL,
  decided_at INTEGER
);
CREATE INDEX IF NOT EXISTS ideas_status ON ideas(status, created_at);
CREATE INDEX IF NOT EXISTS ideas_user ON ideas(user_id);

CREATE TABLE IF NOT EXISTS votes (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idea_id INTEGER NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  value INTEGER NOT NULL CHECK (value IN (-1, 0, 1)),   -- bad, neutral, good
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, idea_id)
);
CREATE INDEX IF NOT EXISTS votes_idea ON votes(idea_id);

-- Sign-ins of accounts closed for breaking the community rules: they can't sign up again. Only the scrambled codes.
CREATE TABLE IF NOT EXISTS closed_signins (
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  closed_at INTEGER NOT NULL,
  PRIMARY KEY (provider, subject)
);

-- The same verified email opens the same account (owner, 20 December 2026). Only a keyed hash of the lower-cased
-- address is kept: HMAC-SHA256(HASH_KEY, "email:" + address), hex. Never the address.
CREATE TABLE IF NOT EXISTS emails (
  code TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS emails_user ON emails(user_id);
CREATE TABLE IF NOT EXISTS closed_emails (
  code TEXT PRIMARY KEY,
  closed_at INTEGER NOT NULL
);

-- One display name per person (owner, 20 December 2026): the folded form of each name (lower case, look-alike letters
-- and accents folded, spaces, dots, dashes and underscores removed).
CREATE TABLE IF NOT EXISTS names (
  key TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE
);
