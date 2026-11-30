CREATE TABLE IF NOT EXISTS listers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,
  phone TEXT,
  pass_hash TEXT,
  pass_salt TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS listings (
  id TEXT PRIMARY KEY,
  lister_id INTEGER NOT NULL,
  lister_name TEXT NOT NULL,
  phone TEXT,
  location TEXT NOT NULL,
  type TEXT NOT NULL,
  name TEXT NOT NULL,
  unit TEXT,
  beds INTEGER,
  area INTEGER,
  price INTEGER NOT NULL,
  status TEXT DEFAULT 'Available',
  listing TEXT DEFAULT 'Sale',
  view TEXT,
  furnishing TEXT,
  handover TEXT,
  description TEXT,
  parking INTEGER,
  maid INTEGER DEFAULT 0,
  study INTEGER DEFAULT 0,
  balcony INTEGER DEFAULT 0,
  photos TEXT DEFAULT '[]',
  ip_hash TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_listings_lister ON listings(lister_id);
CREATE INDEX IF NOT EXISTS idx_listings_created ON listings(created_at);
