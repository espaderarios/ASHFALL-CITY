CREATE TABLE players (
  id TEXT PRIMARY KEY NOT NULL,
  display_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE player_auth (
  id TEXT PRIMARY KEY NOT NULL,
  player_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_user_id TEXT,
  password_hash TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE,
  UNIQUE (player_id, provider),
  UNIQUE (provider, provider_user_id)
);

CREATE TABLE player_sessions (
  session_token_hash TEXT PRIMARY KEY NOT NULL,
  player_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
);

CREATE INDEX player_sessions_by_player ON player_sessions(player_id);
CREATE INDEX player_sessions_by_expiration ON player_sessions(expires_at);

CREATE TABLE player_saves (
  player_id TEXT NOT NULL,
  save_slot INTEGER NOT NULL CHECK (save_slot BETWEEN 1 AND 3),
  save_data TEXT NOT NULL CHECK (json_valid(save_data)),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (player_id, save_slot),
  FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
);

CREATE TABLE auth_rate_limits (
  bucket_hash TEXT PRIMARY KEY NOT NULL,
  window_started_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
