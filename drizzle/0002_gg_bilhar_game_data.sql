DROP TABLE entries;
--> statement-breakpoint
CREATE TABLE profiles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  avatar TEXT NOT NULL DEFAULT 'astro',
  level INTEGER NOT NULL DEFAULT 1,
  xp INTEGER NOT NULL DEFAULT 0,
  coins INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  matches INTEGER NOT NULL DEFAULT 0,
  balls_potted INTEGER NOT NULL DEFAULT 0,
  last_daily TEXT NOT NULL DEFAULT '',
  equipped_cue TEXT NOT NULL DEFAULT 'cue-classic',
  equipped_table TEXT NOT NULL DEFAULT 'table-blue',
  equipped_effect TEXT NOT NULL DEFAULT 'fx-none',
  equipped_frame TEXT NOT NULL DEFAULT 'frame-none',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE inventory (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER NOT NULL,
  item_id TEXT NOT NULL,
  acquired_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER NOT NULL,
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  balance_after INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE mission_progress (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER NOT NULL,
  mission_id TEXT NOT NULL,
  period_key TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  claimed INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE achievements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER NOT NULL,
  achievement_id TEXT NOT NULL,
  unlocked_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE tournaments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  prize INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  bracket TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL
);
