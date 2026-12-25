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
-- How many times each deck was studied on each day: totals only, never who, kept for a month (src/library.js trends).
CREATE TABLE IF NOT EXISTS library_days (id TEXT NOT NULL, day TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (id, day));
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
-- A crew's shared goal: how many cards to clear together, and the crew's one total. crew_counts is only for the daily
-- limit: how many cards of one deck a member got right on one day (UTC). Its rows go once that day is over, and at once
-- when the member leaves or is removed, their account is deleted, the goal ends or the crew ends (src/crews.js).
-- A weekly goal (weekly 1) starts again on Mondays: week is the Monday (UTC) its total belongs to, weeks how many weeks
-- reached the target. A database made before them needs these three lines, once:
--   ALTER TABLE crew_goals ADD COLUMN weekly INTEGER NOT NULL DEFAULT 0;
--   ALTER TABLE crew_goals ADD COLUMN week TEXT;
--   ALTER TABLE crew_goals ADD COLUMN weeks INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS crew_goals (crew TEXT PRIMARY KEY, target INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0,
  weekly INTEGER NOT NULL DEFAULT 0, week TEXT, weeks INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS crew_counts (day TEXT NOT NULL, crew TEXT NOT NULL, uid TEXT NOT NULL, deck TEXT NOT NULL,
  n INTEGER NOT NULL, PRIMARY KEY (day, crew, uid, deck));
-- A crew's chapters: the names its maker typed, in order (pos). uid is the member making one, deck the crew deck that
-- fills it: never both, and an open one has neither. rev goes up with each change (src/crew-chapters.js).
CREATE TABLE IF NOT EXISTS crew_chapters (id TEXT PRIMARY KEY, crew TEXT NOT NULL, name TEXT NOT NULL COLLATE NOCASE,
  pos INTEGER NOT NULL, uid TEXT, deck TEXT, rev INTEGER NOT NULL DEFAULT 0, UNIQUE (crew, name));
CREATE INDEX IF NOT EXISTS crew_chapters_uid ON crew_chapters (uid);
-- Which cards of a crew's decks the crew has covered (src/crew-cards.js): card is a code made from the card's words, and
-- nothing says who got it right. crew_misses is which member missed a card and on which day (UTC), for the round of tough
-- cards, and is never shown. A miss goes when that member gets the card right, after 30 days, once the crew's exam date has
-- passed, and with the member. Rows of both go with the card, the deck and the crew.
CREATE TABLE IF NOT EXISTS crew_cover (crew TEXT NOT NULL, deck TEXT NOT NULL, card TEXT NOT NULL, PRIMARY KEY (crew, deck, card));
CREATE TABLE IF NOT EXISTS crew_misses (crew TEXT NOT NULL, deck TEXT NOT NULL, card TEXT NOT NULL, uid TEXT NOT NULL,
  day TEXT NOT NULL, PRIMARY KEY (crew, deck, card, uid));
CREATE INDEX IF NOT EXISTS crew_misses_uid ON crew_misses (uid);
CREATE INDEX IF NOT EXISTS crew_misses_day ON crew_misses (day);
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
-- Usernames (src/usernames.js): name is lowercase, at is when it was claimed (0: we made it up). until is null while it
-- is in use; a name that was changed or left by a deleted account keeps its row, locked until then, and a deleted
-- account's has no uid. One in use for each account. Rows past until go the next time anyone claims a name. To take a bad
-- one back for good (its page ends at once, they are given another, and their 30 day wait still counts):
--   UPDATE usernames SET until = 9999999999999 WHERE name = '<name>';
CREATE TABLE IF NOT EXISTS usernames (name TEXT PRIMARY KEY, uid TEXT NOT NULL, at INTEGER NOT NULL, until INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS usernames_uid ON usernames (uid) WHERE until IS NULL;
CREATE INDEX IF NOT EXISTS usernames_all ON usernames (uid);
