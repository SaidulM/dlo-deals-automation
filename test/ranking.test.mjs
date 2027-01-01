import test from "node:test";
import assert from "node:assert/strict";
import { rankFacebookCandidates as rank, MAX_FACEBOOK_RANK_CANDIDATES } from "../lib/facebook-ranking.mjs";
const now = Date.parse("2027-01-02T04:30:00Z");
const hash = id => id.toString(16).padStart(64, "0");
function row(id, { market = "IN", discount = 20, payout, key = hash(id), extra = {} } = {}) {
  return { offer_id:id, campaign_id:1, merchant_key:key, updated_ms:now-1000, checked_ms:now-500,
    valid_from:"2027-01-01", valid_until:"2027-01-03",
    metadata:{kind:"product",category:"Home Decor",coupon_code:""},
    proof:{destination:"facebook",market,offer_id:id,campaign_id:1,merchant_key:key,
      updated_ms:now-1000,checked_ms:now,source_verified:true,market_verified:true,
      facebook_verified:true,affiliate_verified:true,commission_positive_verified:true,dedup_clear:true},
    customer_value:{verified:true,currency:market==="IN"?"INR":"USD",original_price_minor:10000,
      offer_price_minor:10000-discount*100}, payout, ...extra };
}
const ids = result => result.ranked.map(x => x.offer_id);
const fixed = (n,currency="INR") => ({verified:true,basis:"fixed",amount_minor:n,currency});
const percent = (rate,base,currency="INR") => ({verified:true,basis:"percent",currency,rate_bps:rate,eligible_subtotal_minor:base,subtotal_verified:true});
test("higher verified comparable payout beats FIFO; exact rational arithmetic and no exposed values",()=>{
  const r=rank([row(1,{payout:fixed(2)}),row(2,{payout:percent(100,999)}),row(3,{payout:fixed(1)})],{now});
  assert.equal(r.mode,"comparable_payout"); assert.deepEqual(ids(r),[2,1,3]);
  assert.deepEqual(Object.keys(r.ranked[0]),["offer_id","campaign_id","merchant_key","updated_ms"]);
  assert.deepEqual(ids(rank([row(4,{payout:percent(1,1)}),row(5,{payout:percent(1,2)})],{now})),[5,4]);
});
test("cross currency or missing comparable payout uses customer value for the entire batch",()=>{
  const rows=[row(1,{payout:fixed(900),discount:10}),row(2,{market:"US",payout:fixed(1,"USD"),discount:40}),row(3,{discount:30})];
  for(const a of [rows,[...rows].reverse()]) {const r=rank(a,{now});assert.equal(r.mode,"customer_value");assert.deepEqual(ids(r),[2,3,1]);}
  assert.equal(rank(rows.slice(0,2),{now}).mode,"customer_value");
});
test("different markets with same verified fixed payout currency may compare without FX",()=>{
 const r=rank([row(1,{payout:fixed(10)}),row(2,{market:"US",payout:fixed(30)})],{now});
 assert.equal(r.mode,"comparable_payout");assert.deepEqual(ids(r),[2,1]);
});
test("reject coupons, generic/unknown category, zero or uncertain commission and missing destination evidence",()=>{
 const valid=row(9);
 const bad=[row(1,{extra:{metadata:{kind:"coupon",category:"Coupons"}}}),row(2,{extra:{metadata:{kind:"product",category:"Unknown"}}}),row(3,{extra:{metadata:{kind:"product",category:"Home Decor",coupon_code:"X"}}})];
 for(const flag of ["source_verified","market_verified","facebook_verified","affiliate_verified","commission_positive_verified","dedup_clear"]){
   const x=row(bad.length+10);x.proof[flag]=false;bad.push(x);
 }
 for(const x of bad) assert.deepEqual(ids(rank([x,valid],{now})),[9]);
});
test("reject zero and malformed supplied payout evidence; absence of estimate still needs positive proof",()=>{
 const cases=[fixed(0),fixed(-1),{...fixed(4),verified:false},percent(0,100),percent(10001,100),
  percent(50,100,"USD"),{...percent(50,100),subtotal_verified:false},{verified:true,basis:"unknown",currency:"INR"}];
 for(const q of cases) assert.equal(rank([row(1,{payout:q})],{now}).status,"no_candidate");
 assert.deepEqual(ids(rank([row(1)],{now})),[1]);
});
test("reject expired, future, invalid calendar date, stale or mismatched revision/identity",()=>{
 const bad=[{valid_until:"2027-01-01"},{valid_from:"2027-01-03"},{valid_until:"2027-02-30"},{checked_ms:now-1800001},{checked_ms:now+1},{updated_ms:now+1}];
 for(const extra of bad) assert.equal(rank([row(1,{extra})],{now}).status,"no_candidate");
 for(const patch of [{checked_ms:now-1800001},{checked_ms:now+1},{checked_ms:now-600},{updated_ms:now},{offer_id:2},{campaign_id:2},{merchant_key:hash(2)},{destination:"telegram"},{market:"GB"}]){
 const x=row(1);Object.assign(x.proof,patch);assert.equal(rank([x],{now}).status,"no_candidate");
 }
});
test("same offer ID is held; same merchant key ranks once, sorted independently of input order",()=>{
 const a=[row(1,{discount:80}),row(1,{discount:10}),row(2,{discount:10,key:hash(42)}),row(3,{discount:60,key:hash(42)}),row(4,{discount:50})];
 for(const rows of [a,[...a].reverse()]){const result=rank(rows,{now});assert.deepEqual(ids(result),[3,4]);assert.equal(result.eligible_count,2);}
});
test("never over three, no slots returns none, bounded snapshot refuses overflow",()=>{
 const rows=Array.from({length:MAX_FACEBOOK_RANK_CANDIDATES},(_,i)=>row(i+1,{discount:i+1}));
 assert.deepEqual(ids(rank(rows,{now})),[20,19,18]);assert.deepEqual(ids(rank(rows,{now,limit:1})),[20]);
 assert.equal(rank(rows,{now,limit:0}).status,"no_slots");
 for(const options of [{now,limit:4},{now:NaN},{now:-1},{}]) assert.equal(rank(rows,options).status,"invalid_batch");
 assert.equal(rank([...rows,row(99)],{now}).status,"invalid_batch");
});
test("don't reward unverified, contradictory or wrong-market customer price data; deterministic expiry/ID ties",()=>{
 const a=row(1,{discount:90});a.customer_value.verified=false;
 const b=row(2,{discount:80});b.customer_value.currency="USD";
 const c=row(3);c.customer_value.offer_price_minor=11000;
 const d=row(4,{discount:1});const e=row(5,{discount:1,extra:{valid_until:"2027-01-02"}});
 assert.deepEqual(ids(rank([a,b,c,d,e],{now})),[5,4,1]);
});
test("input not mutated; no eligible candidate is an acceptable outcome",()=>{
 const r=row(1);const before=structuredClone(r);rank([r],{now});assert.deepEqual(r,before);
 assert.equal(rank([],{now}).status,"no_candidate");
});
