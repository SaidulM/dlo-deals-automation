-- New independent relay tables; apply only after review. No old data or receipts altered.
CREATE TABLE IF NOT EXISTS dlo_relay_nonces (
 scope TEXT NOT NULL,
 nonce TEXT NOT NULL,
 expires_ms INTEGER NOT NULL,
 PRIMARY KEY(scope,nonce)
);
CREATE INDEX IF NOT EXISTS dlo_relay_nonces_expiry ON dlo_relay_nonces(expires_ms);
CREATE TABLE IF NOT EXISTS dlo_relay_proofs (
 destination TEXT NOT NULL CHECK(destination IN ('website','telegram','facebook')),
 offer_id INTEGER NOT NULL,
 campaign_id INTEGER NOT NULL,
 merchant_key TEXT NOT NULL,
 updated_ms INTEGER NOT NULL,
 checked_ms INTEGER NOT NULL,
 expires_ms INTEGER NOT NULL,
 channel_id INTEGER NOT NULL,
 affiliate_url TEXT NOT NULL,
 policy_json TEXT NOT NULL,
 PRIMARY KEY(destination,offer_id)
);


-- Durable per-destination policy holds; never a delivery receipt.
CREATE TABLE IF NOT EXISTS dlo_relay_holds (
 destination TEXT NOT NULL CHECK(destination IN ('website','telegram','facebook')),
 offer_id INTEGER NOT NULL, campaign_id INTEGER NOT NULL, merchant_key TEXT NOT NULL,
 updated_ms INTEGER NOT NULL, checked_ms INTEGER NOT NULL,
 reason TEXT NOT NULL CHECK(reason IN ('channel_unverified','commission_hold','media_hold','publisher_hold','policy_hold','policy_unavailable')),
 retry_after_ms INTEGER NOT NULL, expires_ms INTEGER NOT NULL,
 PRIMARY KEY(destination,offer_id)
);
CREATE INDEX IF NOT EXISTS dlo_relay_holds_expiry ON dlo_relay_holds(expires_ms);
