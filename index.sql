-- Cramdeck's own D1 database (wrangler.toml INDEX, database_name "cramdeck"): the community library and crews.
-- Run it with: npx wrangler d1 execute cramdeck --remote --file index.sql (Ethan's word first).
-- Cramdeck's public library (Ethan, 2026-11-19: "publish your cards to the public database ... a cramdeck community").
-- The one place cards, a display name and a picture sit in this index: only what the owner chose to publish. owner =
-- their account id. A row goes when they unpublish, delete the set or delete the account (src/library.js). Saves and
-- reports are counted once per account; three reports hide a deck.
CREATE TABLE IF NOT EXISTS library (id TEXT PRIMARY KEY, owner TEXT NOT NULL, set_id TEXT NOT NULL, title TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '', cards TEXT NOT NULL, n INTEGER NOT NULL, author TEXT NOT NULL, pic TEXT,
  saves INTEGER NOT NULL DEFAULT 0, reports INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL,
  UNIQUE (owner, set_id));
CREATE INDEX IF NOT EXISTS library_owner ON library (owner);
CREATE TABLE IF NOT EXISTS library_saves (id TEXT NOT NULL, by TEXT NOT NULL, PRIMARY KEY (id, by));
CREATE TABLE IF NOT EXISTS library_reports (id TEXT NOT NULL, by TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (id, by));
-- Cramdeck crews (Ethan, 2026-11-19: "communities you can build with like study groups and classes", named "Crews"):
-- private groups joined by an invite link or a 6-letter code, 50 members at most. Members' display names and pictures,
-- the decks they add (cards included) and, for those who opt in, cards studied in the last 7 days. Only members see a
-- crew. Leaving, removal, ending the crew, deleting a set or an account removes what was theirs (src/crews.js).
CREATE TABLE IF NOT EXISTS crews (id TEXT PRIMARY KEY, name TEXT NOT NULL, code TEXT NOT NULL UNIQUE, owner TEXT NOT NULL,
  exam TEXT, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS crew_members (crew TEXT NOT NULL, uid TEXT NOT NULL, name TEXT NOT NULL, pic TEXT,
  board INTEGER NOT NULL DEFAULT 0, cards INTEGER NOT NULL DEFAULT 0, upd INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL,
  PRIMARY KEY (crew, uid));
CREATE INDEX IF NOT EXISTS crew_members_uid ON crew_members (uid);
CREATE TABLE IF NOT EXISTS crew_decks (id TEXT PRIMARY KEY, crew TEXT NOT NULL, owner TEXT NOT NULL, set_id TEXT NOT NULL,
  title TEXT NOT NULL, cards TEXT NOT NULL, n INTEGER NOT NULL, at INTEGER NOT NULL, UNIQUE (crew, owner, set_id));
CREATE INDEX IF NOT EXISTS crew_decks_owner ON crew_decks (owner);
-- Short share links (cramdeck.fyi/s/<code>): which account's set a code opens, and until when. A row goes when sharing
-- stops, the link expires, or the set or account is deleted (src/cards.js). opens and saves are totals only (never who),
-- and go with the row. A database made before them needs these two lines, once:
--   ALTER TABLE share_links ADD COLUMN opens INTEGER NOT NULL DEFAULT 0;
--   ALTER TABLE share_links ADD COLUMN saves INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS share_links (code TEXT PRIMARY KEY, owner TEXT NOT NULL, set_id TEXT NOT NULL, sh TEXT NOT NULL,
  until INTEGER NOT NULL, opens INTEGER NOT NULL DEFAULT 0, saves INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS share_links_owner ON share_links (owner);
-- Sets shared without an account (cramdeck.fyi/g/<code>, src/guestshare.js): a copy the maker put up by pressing share,
-- for 30 days. del is the hash of the key their browser holds, size the bytes of cards. guest_reports: which account
-- reported a link, '' for everyone signed out together. Both go when the link ends or is stopped.
CREATE TABLE IF NOT EXISTS guest_shares (code TEXT PRIMARY KEY, title TEXT NOT NULL, n INTEGER NOT NULL, size INTEGER NOT NULL,
  del TEXT NOT NULL, at INTEGER NOT NULL, until INTEGER NOT NULL, reports INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0, cards TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS guest_shares_until ON guest_shares (until);
CREATE TABLE IF NOT EXISTS guest_reports (code TEXT NOT NULL, by TEXT NOT NULL, PRIMARY KEY (code, by));
