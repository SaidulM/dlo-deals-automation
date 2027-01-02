-- Shared source and independent destination state. Apply only after owner-reviewed integration.
CREATE TABLE IF NOT EXISTS dlo_source_offers (
 offer_id INTEGER PRIMARY KEY CHECK(offer_id>0),
 campaign_id INTEGER NOT NULL CHECK(campaign_id>0),
 merchant_key TEXT NOT NULL CHECK(length(merchant_key)=64),
 merchant_url TEXT NOT NULL,
 metadata_json TEXT NOT NULL,
 created_ms INTEGER NOT NULL,
 updated_ms INTEGER NOT NULL,
 checked_ms INTEGER NOT NULL,
 valid_from TEXT NOT NULL,
 valid_until TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS dlo_source_expiry ON dlo_source_offers(valid_until,checked_ms);
CREATE TABLE IF NOT EXISTS dlo_lane_jobs (
 destination TEXT NOT NULL CHECK(destination IN ('website','telegram','facebook')),
 offer_id INTEGER NOT NULL REFERENCES dlo_source_offers(offer_id),
 merchant_key TEXT NOT NULL CHECK(length(merchant_key)=64),
 state TEXT NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','reserved','published','uncertain','duplicate','expired')),
 next_attempt_ms INTEGER NOT NULL DEFAULT 0,
 reservation_id TEXT,
 receipt_id TEXT,
 reason TEXT NOT NULL DEFAULT '',
 PRIMARY KEY(destination,offer_id)
);
CREATE INDEX IF NOT EXISTS dlo_lane_ready ON dlo_lane_jobs(destination,state,next_attempt_ms,offer_id);
-- A reserved, published, or ambiguous attempt blocks any second attempt for that merchant.
CREATE UNIQUE INDEX IF NOT EXISTS dlo_lane_merchant_once ON dlo_lane_jobs(destination,merchant_key)
 WHERE state IN ('reserved','published','uncertain');
CREATE TABLE IF NOT EXISTS dlo_lane_health (
 destination TEXT PRIMARY KEY CHECK(destination IN ('source','website','telegram','facebook','cuelinks')),
 next_attempt_ms INTEGER NOT NULL DEFAULT 0,
 failures INTEGER NOT NULL DEFAULT 0,
 reason TEXT NOT NULL DEFAULT ''
);

-- Additive durable full-feed scan cursor. No historical states reset.
CREATE TABLE IF NOT EXISTS dlo_source_cursor (id INTEGER PRIMARY KEY CHECK(id=1), page INTEGER NOT NULL CHECK(page>=1 AND page<=10000));
INSERT OR IGNORE INTO dlo_source_cursor(id,page) VALUES(1,1);
