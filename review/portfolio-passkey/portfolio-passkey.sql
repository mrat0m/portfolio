-- Dedicated portfolio authentication database; never stores tracker records or existing AstroPoint sessions.
CREATE TABLE IF NOT EXISTS portfolio_setup (
 token_hash TEXT PRIMARY KEY, expires INTEGER NOT NULL CHECK (expires > 0)
);
CREATE TABLE IF NOT EXISTS portfolio_flows (
 token_hash TEXT PRIMARY KEY, mode TEXT NOT NULL CHECK (mode IN ('enroll','login')),
 challenge TEXT NOT NULL, expires INTEGER NOT NULL CHECK (expires > 0)
);
CREATE TABLE IF NOT EXISTS portfolio_keys (
 id TEXT PRIMARY KEY, public_key TEXT NOT NULL, counter INTEGER NOT NULL CHECK (counter >= 0),
 transports TEXT NOT NULL, issue_marker TEXT, revoked INTEGER NOT NULL DEFAULT 0 CHECK (revoked IN (0,1))
);
CREATE TABLE IF NOT EXISTS portfolio_sessions (
 token_hash TEXT PRIMARY KEY, key_id TEXT NOT NULL REFERENCES portfolio_keys(id),
 expires INTEGER NOT NULL CHECK (expires > 0)
);
CREATE INDEX IF NOT EXISTS portfolio_setup_expiry ON portfolio_setup(expires);
CREATE INDEX IF NOT EXISTS portfolio_flow_expiry ON portfolio_flows(expires);
CREATE INDEX IF NOT EXISTS portfolio_session_expiry ON portfolio_sessions(expires);

-- At most one moving time window per portfolio owner and operation category.
CREATE TABLE IF NOT EXISTS portfolio_rate_buckets (
 bucket TEXT PRIMARY KEY, window INTEGER NOT NULL, count INTEGER NOT NULL CHECK (count > 0)
);

-- A recovery transaction changes the generation so a previously started setup cannot add a key afterwards.
CREATE TABLE IF NOT EXISTS portfolio_generation (
 singleton INTEGER PRIMARY KEY CHECK (singleton=1), generation INTEGER NOT NULL CHECK (generation >= 0)
);
INSERT OR IGNORE INTO portfolio_generation(singleton,generation) VALUES (1,0);

-- No plaintext pattern, default pattern or browser identifier is stored here.
CREATE TABLE IF NOT EXISTS portfolio_shortcut (
 singleton INTEGER PRIMARY KEY CHECK (singleton=1), tag TEXT NOT NULL CHECK (length(tag)=43)
);
