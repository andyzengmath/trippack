-- API tokens for agents (MCP). Only the SHA-256 of a token is stored; the token itself is shown once.
CREATE TABLE api_tokens (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES owners(id), name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL, last_used_at TEXT);

CREATE INDEX idx_api_tokens_owner ON api_tokens(owner_id);
