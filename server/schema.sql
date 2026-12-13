-- Backgammon Lodge: Spieler mit Elo-Wertung, Partien, Statistik.
CREATE TABLE IF NOT EXISTS players (
  pid TEXT PRIMARY KEY,            -- "cg:<userId>" (CrazyGames, geprüft) oder "g:<zufall>" (Gast)
  pub TEXT NOT NULL UNIQUE,        -- öffentliche Kennung (Hash), markiert die eigene Zeile
  name TEXT NOT NULL,
  rating INTEGER NOT NULL DEFAULT 1200,
  games INTEGER NOT NULL DEFAULT 0,      -- gewertete Online-Partien
  wins INTEGER NOT NULL DEFAULT 0,
  gammons INTEGER NOT NULL DEFAULT 0,
  week TEXT NOT NULL DEFAULT '',          -- Montag der Woche (UTC)
  week_wins INTEGER NOT NULL DEFAULT 0,
  last_ts INTEGER NOT NULL DEFAULT 0,
  first_ts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS players_rating ON players (rating DESC);
CREATE INDEX IF NOT EXISTS players_week ON players (week, week_wins DESC);

CREATE TABLE IF NOT EXISTS games (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  kind TEXT NOT NULL,              -- public / private / bot
  p0 TEXT NOT NULL,
  p1 TEXT NOT NULL,
  winner INTEGER NOT NULL,
  value INTEGER NOT NULL,
  reason TEXT NOT NULL,
  turns INTEGER NOT NULL
);

-- einfache Bremse je IP (gehashte Adresse, 10-Minuten-Fenster)
CREATE TABLE IF NOT EXISTS hits (
  k TEXT PRIMARY KEY,
  n INTEGER NOT NULL
);

-- Statistik je Stunde
CREATE TABLE IF NOT EXISTS hourly (
  h INTEGER PRIMARY KEY,
  games INTEGER NOT NULL DEFAULT 0,      -- Partien Mensch gegen Mensch
  bot_games INTEGER NOT NULL DEFAULT 0,  -- Partien gegen Lodge-Bots
  newp INTEGER NOT NULL DEFAULT 0,       -- neue Online-Spieler
  opens INTEGER NOT NULL DEFAULT 0       -- Geräte, die das Spiel zum ersten Mal öffnen
);
-- ältere Datenbank: ALTER TABLE hourly ADD COLUMN opens INTEGER NOT NULL DEFAULT 0;

-- Trichter: wie viele Geräte erreichen welchen Schritt (je Tag, UTC)
CREATE TABLE IF NOT EXISTS funnel (
  day TEXT NOT NULL,
  ev TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, ev)
);

-- Warteschlange je Stunde: wie viele bekommen einen echten Gegner, wie viele einen Bot, wie viele brechen ab
CREATE TABLE IF NOT EXISTS queue (
  h INTEGER PRIMARY KEY,
  human INTEGER NOT NULL DEFAULT 0,      -- Spieler, die einen Menschen bekommen haben
  human_ms INTEGER NOT NULL DEFAULT 0,   -- Summe ihrer Wartezeit
  bot INTEGER NOT NULL DEFAULT 0,        -- Spieler, die nach der Wartezeit einen Bot bekommen haben
  gaveup INTEGER NOT NULL DEFAULT 0,     -- vor dem Gegner abgebrochen
  gaveup_ms INTEGER NOT NULL DEFAULT 0
);
