// Pure Facebook candidate ranking. No I/O, publication, reservation or authority.
const CATEGORIES = new Set([
  "Beauty & Cosmetics", "Jewelry", "Electronics & Devices",
  "Home Decor", "Outfits & Fashion", "Shoes & Footwear",
]);
const LOCAL_CURRENCY = { IN: "INR", US: "USD" };
const MAX_PROOF_AGE_MS = 30 * 60_000;
export const MAX_FACEBOOK_RANK_CANDIDATES = 20;
const safeInt = n => Number.isSafeInteger(n) && n >= 0;
const positive = n => safeInt(n) && n > 0;
const hash = s => typeof s === "string" && /^[a-f0-9]{64}$/.test(s);
const exactDay = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const recent = (t, now) => safeInt(t) && t <= now && now - t <= MAX_PROOF_AGE_MS;
const own = (o, k) => Object.hasOwn(o, k);

// Optional proven estimate. Money is integer minor units; percentage in basis points.
// Compare exact rational numerators (minor units x 10,000), no FX or rounding guesses.
function payout(candidate, market) {
  const quote = candidate.payout;
  if (quote == null) return { valid: true, value: null };
  if (quote.verified !== true || !["INR", "USD"].includes(quote.currency))
    return { valid: false };
  if (quote.basis === "fixed" && positive(quote.amount_minor))
    return { valid: true, value: { currency: quote.currency, numerator: BigInt(quote.amount_minor) * 10_000n } };
  if (quote.basis === "percent" && quote.currency === LOCAL_CURRENCY[market] &&
      positive(quote.rate_bps) && quote.rate_bps <= 10_000 &&
      positive(quote.eligible_subtotal_minor) && quote.subtotal_verified === true)
    return { valid: true, value: { currency: quote.currency, numerator: BigInt(quote.eligible_subtotal_minor) * BigInt(quote.rate_bps) } };
  return { valid: false }; // supplied malformed/zero/ambiguous quote contradicts usable evidence
}

function discount(candidate, market) {
  const v = candidate.customer_value;
  if (!v || v.verified !== true || v.currency !== LOCAL_CURRENCY[market] ||
      !positive(v.offer_price_minor) || !positive(v.original_price_minor) ||
      v.offer_price_minor > v.original_price_minor) return null;
  return Number((BigInt(v.original_price_minor - v.offer_price_minor) * 10_000n) /
    BigInt(v.original_price_minor));
}

function eligible(c, now, today) {
  if (!c || !positive(c.offer_id) || !positive(c.campaign_id) || !hash(c.merchant_key) ||
      !safeInt(c.updated_ms) || !recent(c.checked_ms, now) || c.updated_ms > c.checked_ms ||
      !exactDay(c.valid_from) || !exactDay(c.valid_until) ||
      c.valid_from > today || c.valid_until < today ||
      c.metadata?.kind !== "product" || !CATEGORIES.has(c.metadata?.category) ||
      c.metadata?.coupon_code) return null;
  const p = c.proof;
  // This object must be constructed by trusted, current server-side checks, not feed metadata.
  if (!p || p.destination !== "facebook" || !own(LOCAL_CURRENCY, p.market) ||
      p.offer_id !== c.offer_id || p.campaign_id !== c.campaign_id ||
      p.merchant_key !== c.merchant_key || p.updated_ms !== c.updated_ms ||
      !recent(p.checked_ms, now) || p.checked_ms < c.checked_ms ||
      p.source_verified !== true || p.market_verified !== true ||
      p.facebook_verified !== true || p.affiliate_verified !== true ||
      p.commission_positive_verified !== true || p.dedup_clear !== true) return null;
  const q = payout(c, p.market);
  if (!q.valid) return null;
  return { offer_id: c.offer_id, campaign_id: c.campaign_id,
    merchant_key: c.merchant_key, market: p.market, valid_until: c.valid_until,
    updated_ms: c.updated_ms, payout: q.value, discount: discount(c, p.market) };
}

const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;

/**
 * Rank a bounded snapshot of already independently verified candidates.
 * Required explicit now (UTC epoch ms). limit 0..3, never a posting instruction.
 * Returns ranked identities only, not payout values, URLs or credentials.
 * @param {any[]} candidates
 * @param {{now?: number, limit?: number}} [options]
 */
export function rankFacebookCandidates(candidates, { now, limit = 3 } = {}) {
  if (!safeInt(now) || now > 8_640_000_000_000_000 ||
      !safeInt(limit) || limit > 3 || !Array.isArray(candidates) ||
      candidates.length > MAX_FACEBOOK_RANK_CANDIDATES)
    return { status: "invalid_batch", mode: "none", eligible_count: 0, ranked: [] };
  if (!limit) return { status: "no_slots", mode: "none", eligible_count: 0, ranked: [] };
  const today = new Date(now).toISOString().slice(0, 10);
  const counts = new Map();
  for (const row of candidates) if (positive(row?.offer_id))
    counts.set(row.offer_id, (counts.get(row.offer_id) || 0) + 1);
  // Duplicate offer IDs are ambiguous snapshots; hold them instead of guessing a revision.
  const rows = candidates.filter(c => counts.get(c?.offer_id) === 1)
    .map(c => eligible(c, now, today)).filter(Boolean);
  if (!rows.length) return { status: "no_candidate", mode: "none", eligible_count: 0, ranked: [] };
  // One comparison mode for the entire batch preserves transitivity. Never compare unlike
  // currencies or promote known estimates over unknown estimates simply because available.
  const currency = rows[0].payout?.currency;
  const comparable = !!currency && rows.every(r => r.payout?.currency === currency);
  const mode = comparable ? "comparable_payout" : "customer_value";
  rows.sort((a, b) => {
    if (comparable) {
      const order = cmp(b.payout.numerator, a.payout.numerator);
      if (order) return order;
    }
    return cmp(b.discount ?? -1, a.discount ?? -1) ||
      cmp(a.valid_until, b.valid_until) || cmp(a.offer_id, b.offer_id);
  });
  const seen = new Set(), unique = [];
  for (const r of rows) {
    if (seen.has(r.merchant_key)) continue;
    seen.add(r.merchant_key);
    unique.push(r);
  }
  return { status: "ok", mode, eligible_count: unique.length,
    ranked: unique.slice(0, limit).map(({offer_id, campaign_id, merchant_key, updated_ms}) =>
      ({offer_id, campaign_id, merchant_key, updated_ms})) };
}
