-- TripPack initial schema. Deletes never rely on ON DELETE: callers delete children before parents in one batch.

CREATE TABLE owners (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL);

CREATE TABLE passkeys (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES owners(id),
  public_key TEXT NOT NULL, counter INTEGER NOT NULL DEFAULT 0, transports TEXT NOT NULL DEFAULT '[]',
  device_name TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, last_used_at TEXT);

CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES owners(id),
  expires_at TEXT NOT NULL, created_at TEXT NOT NULL);

-- owner_id NULL = invite a new owner; set = add a device for that owner
CREATE TABLE invites (token_hash TEXT PRIMARY KEY,
  owner_id TEXT REFERENCES owners(id),
  created_by TEXT NOT NULL REFERENCES owners(id), expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL);

CREATE TABLE auth_challenges (id TEXT PRIMARY KEY, challenge TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('setup','invite','login')),
  payload TEXT NOT NULL DEFAULT '{}', expires_at TEXT NOT NULL);

-- value holds JSON
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE modules (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  rule TEXT NOT NULL, default_per TEXT NOT NULL CHECK (default_per IN ('each','group')),
  default_visibility TEXT NOT NULL CHECK (default_visibility IN ('private','public')),
  custom_categories TEXT NOT NULL DEFAULT '[]', sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT);

CREATE TABLE module_items (id TEXT PRIMARY KEY, module_id TEXT NOT NULL REFERENCES modules(id),
  name TEXT NOT NULL, category TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('pack','todo')),
  per TEXT CHECK (per IN ('each','group')), visibility TEXT CHECK (visibility IN ('private','public')),
  qty TEXT NOT NULL, phase TEXT NOT NULL CHECK (phase IN ('outbound','return')), no_return INTEGER,
  note TEXT NOT NULL DEFAULT '', sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT);

CREATE TABLE trips (id TEXT PRIMARY KEY, name TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL,
  destinations TEXT NOT NULL DEFAULT '[]', home_country TEXT NOT NULL DEFAULT 'US', tags TEXT NOT NULL DEFAULT '[]',
  theme TEXT CHECK (theme IN ('ski','home','default')), module_overrides TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL);

CREATE TABLE travelers (id TEXT PRIMARY KEY, trip_id TEXT NOT NULL REFERENCES trips(id), name TEXT NOT NULL,
  owner_id TEXT REFERENCES owners(id), sort INTEGER NOT NULL DEFAULT 0);

CREATE TABLE legs (id TEXT PRIMARY KEY, trip_id TEXT NOT NULL REFERENCES trips(id),
  kind TEXT NOT NULL CHECK (kind IN ('outbound','move','return')), name TEXT NOT NULL, sort INTEGER NOT NULL);

CREATE TABLE itinerary_items (id TEXT PRIMARY KEY, trip_id TEXT NOT NULL REFERENCES trips(id),
  type TEXT NOT NULL CHECK (type IN ('flight','lodging','car','train','ticket','other')), title TEXT NOT NULL DEFAULT '',
  start_at TEXT, end_at TEXT, start_tz TEXT, end_tz TEXT,
  from_place TEXT NOT NULL DEFAULT '', to_place TEXT NOT NULL DEFAULT '', from_country TEXT, to_country TEXT,
  address TEXT NOT NULL DEFAULT '', vendor TEXT NOT NULL DEFAULT '', confirmation TEXT NOT NULL DEFAULT '',
  traveler_ids TEXT, has_kitchen INTEGER, note TEXT NOT NULL DEFAULT '', external_ref TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL);

CREATE TABLE trip_items (id TEXT PRIMARY KEY, trip_id TEXT NOT NULL REFERENCES trips(id),
  leg_id TEXT NOT NULL REFERENCES legs(id), source_module_id TEXT, source_item_id TEXT,
  name TEXT NOT NULL, category TEXT NOT NULL, kind TEXT NOT NULL, per TEXT NOT NULL, visibility TEXT NOT NULL,
  qty TEXT NOT NULL, phase TEXT NOT NULL, no_return INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '',
  assignee_id TEXT REFERENCES travelers(id),
  to_buy INTEGER NOT NULL DEFAULT 0, undecided INTEGER NOT NULL DEFAULT 0, skip INTEGER NOT NULL DEFAULT 0,
  edited INTEGER NOT NULL DEFAULT 0, stale INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT);

CREATE TABLE checks (trip_item_id TEXT NOT NULL REFERENCES trip_items(id), traveler_key TEXT NOT NULL,
  leg_id TEXT NOT NULL REFERENCES legs(id), checked_by TEXT, checked_at TEXT NOT NULL,
  PRIMARY KEY (trip_item_id, traveler_key, leg_id));

CREATE INDEX idx_passkeys_owner ON passkeys(owner_id);
CREATE INDEX idx_module_items_module ON module_items(module_id);
CREATE INDEX idx_travelers_trip ON travelers(trip_id);
CREATE INDEX idx_legs_trip ON legs(trip_id);
CREATE INDEX idx_itinerary_trip ON itinerary_items(trip_id);
CREATE INDEX idx_trip_items_trip ON trip_items(trip_id);
CREATE UNIQUE INDEX idx_itinerary_ref ON itinerary_items(trip_id, external_ref) WHERE external_ref IS NOT NULL;
