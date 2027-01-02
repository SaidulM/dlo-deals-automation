-- Draft only: apply to a dedicated owner-controlled D1 after integration review.
CREATE TABLE IF NOT EXISTS facebook_publish_lane (
  lane TEXT PRIMARY KEY,
  state TEXT NOT NULL CHECK (state IN ('ready','claimed','quarantined')),
  claim TEXT,
  retry_at INTEGER NOT NULL DEFAULT 0,
  reason TEXT
);
CREATE TABLE IF NOT EXISTS facebook_publish_receipts (
  lane TEXT NOT NULL,
  offer_id TEXT NOT NULL,
  merchant_digest TEXT NOT NULL,
  claim TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('reserved','published','uncertain')),
  attempted_at INTEGER NOT NULL,
  post_id TEXT,
  reason TEXT,
  PRIMARY KEY (lane, offer_id),
  UNIQUE (lane, merchant_digest)
);

-- Additive, repeatable migration; legacy receipts count toward the cap.
CREATE INDEX IF NOT EXISTS facebook_receipts_lane_attempted_at
  ON facebook_publish_receipts (lane, attempted_at);
-- Defense in depth for older callers: refuse the fourth reservation atomically.
-- IST is UTC+05:30 year-round; attempted_at is Unix epoch milliseconds.
CREATE TRIGGER IF NOT EXISTS facebook_receipts_daily_cap_v1
BEFORE INSERT ON facebook_publish_receipts
WHEN NEW.attempted_at < 0 OR typeof(NEW.attempted_at) <> 'integer' OR (
  SELECT COUNT(*) FROM facebook_publish_receipts
  WHERE lane=NEW.lane
    AND attempted_at >= ((NEW.attempted_at + 19800000) / 86400000) * 86400000 - 19800000
    AND attempted_at < (((NEW.attempted_at + 19800000) / 86400000) + 1) * 86400000 - 19800000
) >= 3
BEGIN
  SELECT RAISE(IGNORE);
END;

-- New reservations only during the first five minutes of the three fixed IST slots.
-- Existing historical receipts remain untouched and count toward the daily cap.
CREATE TRIGGER IF NOT EXISTS facebook_receipts_slot_v1
BEFORE INSERT ON facebook_publish_receipts
WHEN ((NEW.attempted_at + 19800000) % 86400000) / 3600000 NOT IN (10,12,19)
 OR ((NEW.attempted_at + 19800000) % 3600000) >= 300000
 OR EXISTS(SELECT 1 FROM facebook_publish_receipts WHERE lane=NEW.lane
    AND attempted_at >= ((NEW.attempted_at + 19800000) / 3600000) * 3600000 - 19800000
    AND attempted_at < ((NEW.attempted_at + 19800000) / 3600000) * 3600000 - 19800000 + 300000)
BEGIN SELECT RAISE(IGNORE); END;
