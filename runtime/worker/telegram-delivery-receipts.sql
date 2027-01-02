-- Optional only for a separately reviewed Telegram Worker cutover. No credentials.
-- Persistent reservations include attempts with unknown delivery outcome; never
-- clear these automatically. Unique constraints serialize across Worker isolates.
CREATE TABLE IF NOT EXISTS telegram_delivery_receipts (
  channel_id TEXT NOT NULL,
  offer_id TEXT NOT NULL,
  merchant_key TEXT NOT NULL,
  attempted_at TEXT NOT NULL,
  PRIMARY KEY (channel_id, offer_id),
  UNIQUE (channel_id, merchant_key)
);
