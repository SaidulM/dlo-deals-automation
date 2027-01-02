// Dedicated D1 adapter. No I/O at import; apply schema separately, never auto-reset claims.
const IST_OFFSET_MS=19800000, DAY_MS=86400000, MAX_DAILY_ATTEMPTS=3;
const istDayStart=now=>Math.floor((now+IST_OFFSET_MS)/DAY_MS)*DAY_MS-IST_OFFSET_MS;
export function facebookSlot(now){if(!Number.isSafeInteger(now)||now<0)return null;const d=new Date(now+IST_OFFSET_MS),h=d.getUTCHours();return [10,12,19].includes(h)&&d.getUTCMinutes()<5?Math.floor((now+IST_OFFSET_MS)/3600000)*3600000-IST_OFFSET_MS:null;}
// Clock is sampled immediately before durable reservation, not at preflight start.
export function createFacebookReceiptStore(db,clock=Date.now,relay=null){
 const changed=r=>r?.success===true&&r.meta?.changes===1;
 const one=(r)=>r?.success===true&&Number.isInteger(r.meta?.changes);
 return {
  async claim({lane,key,now}){
   if(!db?.prepare||!db?.batch)return null;
   const claim=crypto.randomUUID();
   const init=await db.prepare("INSERT OR IGNORE INTO facebook_publish_lane(lane,state,retry_at) VALUES (?1,'ready',0)").bind(lane).run();
   if(!one(init))return null;
   const r=await db.prepare("UPDATE facebook_publish_lane SET state='claimed',claim=?2,reason=NULL WHERE lane=?1 AND state='ready' AND retry_at<=?3 AND NOT EXISTS(SELECT 1 FROM facebook_publish_receipts WHERE lane=?1 AND offer_id=?4)").bind(lane,claim,now,key).run();
   return changed(r)?claim:null;
  },
  async reserve({lane,key,claim,merchantDigest}){
   const attemptedAt=clock();
   if(!Number.isSafeInteger(attemptedAt)||attemptedAt<0||attemptedAt>Number.MAX_SAFE_INTEGER-DAY_MS-IST_OFFSET_MS)return false;
   const start=istDayStart(attemptedAt),slot=facebookSlot(attemptedAt);if(slot===null)return false;
   // Single atomic write, counting every durable attempt irrespective of state.
   const relayGate=relay?.source?" AND EXISTS (SELECT 1 FROM dlo_relay_proofs p JOIN dlo_source_offers s ON s.offer_id=p.offer_id AND s.campaign_id=p.campaign_id AND s.merchant_key=p.merchant_key AND s.updated_ms=p.updated_ms AND s.checked_ms=p.checked_ms WHERE p.destination='facebook' AND p.offer_id=?11 AND p.campaign_id=?12 AND p.merchant_key=?4 AND p.updated_ms=?13 AND p.checked_ms=?14 AND p.expires_ms>?5 AND NOT EXISTS(SELECT 1 FROM dlo_relay_holds h WHERE h.destination=p.destination AND h.offer_id=p.offer_id AND h.campaign_id=p.campaign_id AND h.merchant_key=p.merchant_key AND h.updated_ms=p.updated_ms AND h.checked_ms>=p.checked_ms))":""; 
   const r=await db.prepare("INSERT OR IGNORE INTO facebook_publish_receipts (lane,offer_id,merchant_digest,claim,state,attempted_at) SELECT ?1,?2,?4,?3,'reserved',?5 WHERE EXISTS(SELECT 1 FROM facebook_publish_lane WHERE lane=?1 AND state='claimed' AND claim=?3) AND (SELECT COUNT(*) FROM facebook_publish_receipts WHERE lane=?1 AND attempted_at>=?6 AND attempted_at<?7)<?8 AND NOT EXISTS(SELECT 1 FROM facebook_publish_receipts WHERE lane=?1 AND attempted_at>=?9 AND attempted_at<?10)"+relayGate).bind(lane,key,claim,merchantDigest,attemptedAt,start,start+DAY_MS,MAX_DAILY_ATTEMPTS,slot,slot+300000,...(relay?.source?[relay.source.offer_id,relay.source.campaign_id,relay.source.updated_ms,relay.source.checked_ms]:[])).run();
   return changed(r);
  },
  async finish({lane,key,claim,status,reason,retryAt,postId}){
   if(!["held","published","uncertain"].includes(status))return false;
   if(status==="held"){
    // Releasing preflight holds is safe only if no matching reserved receipt exists.
    const r=await db.prepare("UPDATE facebook_publish_lane SET state=CASE WHEN EXISTS(SELECT 1 FROM facebook_publish_receipts WHERE lane=?1 AND offer_id=?2 AND claim=?3) THEN 'quarantined' ELSE 'ready' END,claim=NULL,retry_at=?4,reason=?5 WHERE lane=?1 AND claim=?3 AND state='claimed'").bind(lane,key,claim,retryAt,reason).run();
    return changed(r);
   }
   const results=await db.batch([
    db.prepare("UPDATE facebook_publish_receipts SET state=?4,post_id=?5,reason=?6 WHERE lane=?1 AND offer_id=?2 AND claim=?3 AND state='reserved'").bind(lane,key,claim,status,postId,reason),
    db.prepare("UPDATE facebook_publish_lane SET state=CASE WHEN ?4='published' THEN 'ready' ELSE 'quarantined' END,claim=NULL,retry_at=?5,reason=?6 WHERE lane=?1 AND state='claimed' AND claim=?3 AND EXISTS(SELECT 1 FROM facebook_publish_receipts WHERE lane=?1 AND offer_id=?2 AND claim=?3 AND state=?4)").bind(lane,key,claim,status,retryAt,reason)
   ]);
   return Array.isArray(results)&&results.length===2&&results.every(changed);
  }
 };
}
