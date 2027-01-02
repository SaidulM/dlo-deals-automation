import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {signRelayHeaders,handleSourceRelay,loadRelayProof} from "./source-relay.mjs";
import {TARGETS} from "./shared-deal-source.mjs";
import {reviewedPositiveCommission} from "./cuelinks-commission-policy.mjs";
const schema=readFileSync(new URL("./shared-deal-source.sql",import.meta.url),"utf8")+readFileSync(new URL("./source-relay.sql",import.meta.url),"utf8");
const now=Date.parse("2027-01-01T09:00:00Z"),secret="a".repeat(64),path="/internal/dlo/source",merchant="https://jockey.in/item/42";
function dbFixture(){const sql=new DatabaseSync(":memory:");sql.exec(schema);
 const run=(q,a,m)=>{const st=sql.prepare(q);if(m==="first")return st.get(...a)||null;const x=st.run(...a);return {success:true,meta:{changes:Number(x.changes)}};};
 const db={prepare:q=>({bind:(...a)=>({run:async()=>run(q,a),first:async()=>run(q,a,"first"),_run:()=>run(q,a)})}),batch:async statements=>{sql.exec("BEGIN");try{const out=statements.map(s=>s._run());sql.exec("COMMIT");return out;}catch(e){sql.exec("ROLLBACK");throw e;}}};
 return {db,sql};}
const track=d=>"https://linksredirect.com/?cid="+TARGETS[d].cid+"&url="+encodeURIComponent(merchant);
const channel=d=>({id:TARGETS[d].cid,source_url:TARGETS[d].source,status:"approved",category:({website:"Deal & Coupon Website",telegram:"Telegram",facebook:"Facebook Page"})[d]});
const offer=d=>({id:99,campaign_id:1,campaign_name:"Jockey",title:"Cotton shirt",description:"Plain shirt",terms:"Current terms",offer_type:"deal",status:"live",start_date:"2027-01-01",end_date:"2027-01-02",created_at:"2027-01-01T08:00:00Z",updated_at:"2027-01-01T08:30:00Z",tracking_url:track(d),currency:"INR",discount_price:299});
const campaign={id:1,name:"Jockey",domain:"jockey.in",campaign_type:"CPS",access_status:"approved",deeplink_allowed:true,social_media_publishers_allowed:true,countries:[{iso:"IN"}],media:{allowed:["Deals","Telegram"],disallowed:[]},platforms:{allowed:["Web"],disallowed:[]},payout:"0.5",payout_type:"CPS"};
const evidence=d=>({destination:d,channel:channel(d),offer:offer(d),conversion:{affiliated:true,original_url:merchant,tracking_url:track(d),campaign:{id:1}}});
const envelope=()=>({version:1,source_destination:"telegram",source_channel:channel("telegram"),fetched_ms:now-1000,candidates:[{offer:offer("telegram"),campaign,proofs:[evidence("website")]}]});
const normalizeMerchant=x=>x===merchant?x:null;
const opts={secret,now,enabled:true,normalizeOptions:{normalizeMerchant,classify:()=>({kind:"product",category:"Outfits & Fashion"})},commissionEligible:c=>Number(c.payout)>0,permits:()=>true,deliveryPolicy:()=>true};
async function req(body,{nonce="1".repeat(32),key=secret,ts=now,changed=false,route=path}={}){
 const value=JSON.stringify(body);const headers=await signRelayHeaders(key,path,value,ts,nonce);return new Request("https://worker.example.com"+route,{method:"POST",headers,body:changed?value+" ":value});
}
test("default hold, bad HMAC, stale timestamp and path mismatch never accept rows",async()=>{const {db,sql}=dbFixture();for(const [r,o] of [[await req(envelope()),{enabled:false}],[await req(envelope(),{key:"b".repeat(64)}),{}],[await req(envelope(),{changed:true}),{}],[await req(envelope(),{ts:now-301000}),{}],[await req(envelope(),{route:path+"?x=1"}),{}]]){const out=await handleSourceRelay(r,{...opts,db,...o});assert(out.status>=400);}assert.equal(sql.prepare("SELECT COUNT(*) n FROM dlo_source_offers").get().n,0);assert.equal(sql.prepare("SELECT COUNT(*) n FROM dlo_relay_nonces").get().n,0);sql.close();});
test("valid signed bounded source and destination proof persisted, replay blocked",async()=>{
 const {db,sql}=dbFixture(),r=await handleSourceRelay(await req(envelope()),{...opts,db});assert.equal(r.status,200);assert.deepEqual(await r.json(),{status:"accepted",candidates:1,proofs:1,held:0,retry:0});
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM dlo_lane_jobs").get().n,3);
 const source=sql.prepare("SELECT * FROM dlo_source_offers").get();source.metadata=JSON.parse(source.metadata_json);
 const proof=await loadRelayProof(db,"website",source,{...opts,normalizeMerchant});assert.equal(proof.affiliate_url,track("website"));assert.equal(await loadRelayProof(db,"telegram",source,{...opts,normalizeMerchant}),null);
 assert.equal(await loadRelayProof(db,"website",source,{...opts,normalizeMerchant,commissionEligible:()=>false}),null);
 assert.equal(await loadRelayProof(db,"website",source,{...opts,normalizeMerchant,now:now+31*60000}),null);
 assert.equal(await loadRelayProof(db,"website",{...source,checked_ms:source.checked_ms+1},{...opts,normalizeMerchant}),null);
 assert.equal((await handleSourceRelay(await req(envelope()),{...opts,db})).status,409);sql.close();
});
test("signed but invalid candidate, nonpositive commission, wrong country and mismatched conversion all held",async()=>{
 for(const mutate of [
 b=>{b.source_channel.status="pending";},
 b=>{b.candidates[0].secret="fixture";},
 b=>{b.candidates[0].offer.id=990001;},
 b=>{b.candidates[0].campaign={...campaign,payout:"0"};},
 b=>{b.candidates[0].campaign={...campaign,countries:[{iso:"GB"}]};},
 b=>{b.candidates[0].proofs[0]=evidence("telegram");b.candidates[0].proofs[0].conversion.tracking_url=track("website");},
 b=>{b.candidates[0].proofs[0].offer.title="Changed item";},
 b=>{b.candidates[0].proofs[0].conversion.affiliated=false;},
 b=>{b.candidates[0].campaign={...campaign,domain:"different.com"};},
 ]){const {db,sql}=dbFixture(),b=envelope();mutate(b);const r=await handleSourceRelay(await req(b),{...opts,db});assert(r.status>=400);assert.equal(sql.prepare("SELECT COUNT(*) n FROM dlo_source_offers").get().n,0);sql.close();}
});
test("policy absent, unknown proof, and storage failure cannot enable proof lookup",async()=>{const {db,sql}=dbFixture();assert.equal((await handleSourceRelay(await req(envelope()),{...opts,db,commissionEligible:undefined})).status,503);const b=envelope();b.candidates[0].proofs=[];assert.equal((await handleSourceRelay(await req(b),{...opts,db})).status,200);const source=sql.prepare("SELECT * FROM dlo_source_offers").get();source.metadata=JSON.parse(source.metadata_json);assert.equal(await loadRelayProof(db,"website",source,{...opts,normalizeMerchant}),null);sql.close();});

test("current reviewed asynchronous commission policy receives exact signed raw offer and destination, rechecks persisted evidence",async()=>{
 const {db,sql}=dbFixture(),b=envelope(),item=b.candidates[0];
 item.campaign={...item.campaign,payout_categories:[],payout_currency:"INR",important_info_html:"<p>No restrictions</p>"};
 item.offer={...item.offer,terms:"No restrictions"};
 item.proofs[0].offer={...item.proofs[0].offer,terms:"No restrictions"};
 const checks=[];
 const commissionEligible=async(c,m,o,d,at)=>{checks.push(d);return !!await reviewedPositiveCommission({campaign:c,offer:o,destination:d,reviews:{},now:at});};
 const policy={...opts,commissionEligible,permits:async()=>true,deliveryPolicy:async()=>true};
 const r=await handleSourceRelay(await req(b),{...policy,db});assert.equal(r.status,200);assert.deepEqual(checks,["telegram","website"]);
 const source=sql.prepare("SELECT * FROM dlo_source_offers").get();source.metadata=JSON.parse(source.metadata_json);
 assert(await loadRelayProof(db,"website",source,{...policy,normalizeMerchant}));assert.equal(checks.at(-1),"website");
 assert.equal(await loadRelayProof(db,"website",source,{...policy,normalizeMerchant,commissionEligible:async()=>({eligible:true})}),null);
 sql.close();
});

test("held Facebook cannot block valid website or source; reverse order and reverse destination",async()=>{
 for(const d of ["website","facebook"])for(const reverse of [false,true]){
  const {db,sql}=dbFixture(),b=envelope();
  b.candidates[0].proofs.push(evidence("facebook"));
  if(reverse)b.candidates[0].proofs.reverse();
  const r=await handleSourceRelay(await req(b),{...opts,db,deliveryPolicy:x=>x!==d});
  assert.equal(r.status,200);assert.deepEqual(await r.json(),{status:"accepted",candidates:1,proofs:1,held:1,retry:0});
  const source=sql.prepare("SELECT * FROM dlo_source_offers").get();source.metadata=JSON.parse(source.metadata_json);
  const hold=sql.prepare("SELECT * FROM dlo_relay_holds").get();assert.equal(hold.destination,d);assert.equal(hold.reason,"publisher_hold");assert(hold.retry_after_ms>now);
  assert.equal(await loadRelayProof(db,d,source,{...opts,normalizeMerchant}),null);
  assert(await loadRelayProof(db,d==="website"?"facebook":"website",source,{...opts,normalizeMerchant}));
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM dlo_lane_jobs").get().n,3);
  sql.close();
 }
});
test("independent hold reasons include commission, media, revoked channel, thrown policy",async()=>{
 for(const [reason,extra,mutate] of [
  ["commission_hold",{commissionEligible:(c,m,o,d)=>d!=="facebook"},()=>{}],
  ["media_hold",{permits:(c,d)=>d!=="facebook"},()=>{}],
  ["channel_unverified",{},b=>{b.candidates[0].proofs[1].channel.status="pending";}],
  ["policy_unavailable",{deliveryPolicy:d=>{if(d==="facebook")throw Error("fake");return true;}},()=>{}]
 ]){
  const {db,sql}=dbFixture(),b=envelope();b.candidates[0].proofs.push(evidence("facebook"));mutate(b);
  const r=await handleSourceRelay(await req(b),{...opts,...extra,db});assert.equal(r.status,200);
  assert.deepEqual(await r.json(),{status:"accepted",candidates:1,proofs:1,held:1,retry:0});
  assert.equal(sql.prepare("SELECT reason FROM dlo_relay_holds").get().reason,reason);sql.close();
 }
});
test("malformed second proof rejects the entire envelope even if destination policy denies",async()=>{
 for(const mutate of [
  p=>p.conversion.tracking_url=track("website"),
  p=>p.channel.id=TARGETS.website.cid,
  p=>p.offer.terms="tampered terms",
  p=>p.conversion.original_url="https://jockey.in/item/43",
  p=>p.conversion.tracking_url+="&cid="+TARGETS.facebook.cid
 ]){
  const {db,sql}=dbFixture(),b=envelope(),p=evidence("facebook");mutate(p);b.candidates[0].proofs.push(p);
  const r=await handleSourceRelay(await req(b),{...opts,db,deliveryPolicy:d=>d!=="facebook"});assert.equal(r.status,400);
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM dlo_source_offers").get().n,0);
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM dlo_relay_holds").get().n,0);sql.close();
 }
});
test("later signed revision revokes held proof, retry restores only fresh proof; stale read fails",async()=>{
 const {db,sql}=dbFixture(),first=envelope();
 let r=await handleSourceRelay(await req(first),{...opts,db});assert.equal(r.status,200);
 const row=()=>{const x=sql.prepare("SELECT * FROM dlo_source_offers").get();return {...x,metadata:JSON.parse(x.metadata_json)};};
 const old=row();assert(await loadRelayProof(db,"website",old,{...opts,normalizeMerchant}));
 const held=envelope();held.fetched_ms=now;
 r=await handleSourceRelay(await req(held,{nonce:"2".repeat(32)}),{...opts,db,deliveryPolicy:()=>false});
 assert.deepEqual(await r.json(),{status:"accepted",candidates:1,proofs:0,held:1,retry:0});
 assert.equal(await loadRelayProof(db,"website",old,{...opts,normalizeMerchant}),null);
 assert.equal(await loadRelayProof(db,"website",row(),{...opts,normalizeMerchant}),null);
 const again=envelope();again.fetched_ms=now+1000;
 r=await handleSourceRelay(await req(again,{nonce:"3".repeat(32),ts:now+2000}),{...opts,db,now:now+2000});
 assert.deepEqual(await r.json(),{status:"accepted",candidates:1,proofs:1,held:0,retry:0});
 assert(await loadRelayProof(db,"website",row(),{...opts,normalizeMerchant,now:now+2000}));
 assert.equal(await loadRelayProof(db,"website",old,{...opts,normalizeMerchant,now:now+2000}),null);
 assert.equal(await loadRelayProof(db,"website",row(),{...opts,normalizeMerchant,deliveryPolicy:()=>false,now:now+2000}),null);
 sql.close();
});
test("same timestamp hold invalidates previously stored proof without receipt changes",async()=>{
 const {db,sql}=dbFixture(),b=envelope();await handleSourceRelay(await req(b),{...opts,db});
 const row=sql.prepare("SELECT * FROM dlo_source_offers").get();row.metadata=JSON.parse(row.metadata_json);
 const held=await handleSourceRelay(await req(b,{nonce:"2".repeat(32)}),{...opts,db,deliveryPolicy:()=>false});
 assert.deepEqual(await held.json(),{status:"accepted",candidates:1,proofs:0,held:1,retry:0});
 assert.equal(await loadRelayProof(db,"website",row,{...opts,normalizeMerchant}),null);
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM dlo_lane_jobs WHERE state='queued'").get().n,3);sql.close();
});
test("stale evidence cannot overwrite newer proof and reports retry rather than success",async()=>{
 const {db,sql}=dbFixture(),b=envelope();await handleSourceRelay(await req(b),{...opts,db});
 const old=envelope();old.fetched_ms-=1000;
 const r=await handleSourceRelay(await req(old,{nonce:"4".repeat(32)}),{...opts,db,deliveryPolicy:()=>false});
 assert.deepEqual(await r.json(),{status:"accepted",candidates:1,proofs:0,held:0,retry:1});
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM dlo_relay_holds").get().n,0);sql.close();
});

test("same-check retry cannot clear a durable hold; fresh evidence required",async()=>{
 const {db,sql}=dbFixture(),b=envelope();
 await handleSourceRelay(await req(b),{...opts,db,deliveryPolicy:()=>false});
 const r=await handleSourceRelay(await req(b,{nonce:"2".repeat(32)}),{...opts,db});
 assert.deepEqual(await r.json(),{status:"accepted",candidates:1,proofs:0,held:0,retry:1});
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM dlo_relay_proofs").get().n,0);sql.close();
});
test("failed durable hold write is uncertain, never acknowledged",async()=>{
 const {db,sql}=dbFixture(),base=db.prepare;
 db.prepare=q=>{if(q.startsWith("INSERT INTO dlo_relay_holds"))return {bind:()=>({run:async()=>({success:false})})};return base(q);};
 const r=await handleSourceRelay(await req(envelope()),{...opts,db,deliveryPolicy:()=>false});
 assert.equal(r.status,503);assert.equal(sql.prepare("SELECT COUNT(*) n FROM dlo_relay_proofs").get().n,0);sql.close();
});

test("actual Worker intake route default off, authenticated and no network/write-to-publisher",async t=>{
 const {default:worker}=await import("./worker.js");
 const {db,sql}=dbFixture(),at=Date.now(),date=new Date(at).toISOString().slice(0,10),created=new Date(at-60000).toISOString(),updated=new Date(at-30000).toISOString();
 const b=envelope();b.fetched_ms=at-1000;
 const item=b.candidates[0];item.campaign={...campaign,payout_categories:[],payout_currency:"INR",important_info_html:"<p>No restrictions</p>"};
 const fresh=d=>({...offer(d),terms:"No restrictions",categories:[{id:1,name:"Fashion"}],created_at:created,updated_at:updated,start_date:date,end_date:date});
 item.offer=fresh("telegram");item.proofs=[{...evidence("website"),offer:fresh("website")},{...evidence("facebook"),offer:fresh("facebook")}];
 const env={ENABLE_SHARED_DEAL_SOURCE:"1",DLO_SHARED_DB:db,DLO_SOURCE_RELAY_SECRET:secret,CUELINKS_WEBSITE_CHANNEL_ID:String(TARGETS.website.cid),PUBLIC_SITE_URL:TARGETS.website.source,ENABLE_DLO_RELAY_WEBSITE_PROOFS:"1",ENABLE_VALID_ONGOING_OFFERS:"1"};
 const request=async(n,body=b,key=secret,route=path)=>req(body,{nonce:n.repeat(32),ts:at,key,route});
 const spy=t.mock.method(globalThis,"fetch",()=>{throw Error("network forbidden");});
 const kv={get(){throw Error("KV unavailable");},put(){throw Error("unexpected publication");}};
 env.DEALS_KV=kv;
 assert.equal((await worker.fetch(await request("1"),env)).status,404);
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM dlo_relay_nonces").get().n,0);
 const enabled={...env,ENABLE_DLO_SOURCE_RELAY:"1"};
 assert.equal((await worker.fetch(await request("2",b,"b".repeat(64)),enabled)).status,401);
 assert.equal((await worker.fetch(await request("3",b,secret,path+"?q=1"),enabled)).status,400);
 const accepted=await worker.fetch(await request("4"),enabled);
 assert.equal(accepted.status,200);assert.equal(accepted.headers.get("X-Robots-Tag"),"noindex, nofollow");
 assert.deepEqual(await accepted.json(),{status:"accepted",candidates:1,proofs:1,held:1,retry:0});
 assert.equal(sql.prepare("SELECT destination FROM dlo_relay_proofs").get().destination,"website");
 assert.equal(sql.prepare("SELECT destination FROM dlo_relay_holds").get().destination,"facebook");
 assert.equal((await worker.fetch(await request("4"),enabled)).status,409);
 assert.equal(spy.mock.callCount(),0);sql.close();
});
test("actual Worker route rejects zero commission and holds proof when lane config is missing",async()=>{
 const {default:worker}=await import("./worker.js");
 const {db,sql}=dbFixture(),at=Date.now(),date=new Date(at).toISOString().slice(0,10);
 const b=envelope();b.fetched_ms=at-1000;
 const item=b.candidates[0];item.campaign={...campaign,payout_categories:[],payout_currency:"INR",important_info_html:"<p>No restrictions</p>"};
 const fresh=d=>({...offer(d),terms:"No restrictions",categories:[{id:1,name:"Fashion"}],created_at:new Date(at-60000).toISOString(),updated_at:new Date(at-30000).toISOString(),start_date:date,end_date:date});
 item.offer=fresh("telegram");item.proofs=[{...evidence("website"),offer:fresh("website")}];
 const env={ENABLE_SHARED_DEAL_SOURCE:"1",ENABLE_DLO_SOURCE_RELAY:"1",DLO_SHARED_DB:db,DLO_SOURCE_RELAY_SECRET:secret,ENABLE_VALID_ONGOING_OFFERS:"1"};
 const zero=structuredClone(b);zero.candidates[0].campaign.payout="0";
 assert.equal((await worker.fetch(await req(zero,{nonce:"6".repeat(32),ts:at}),env)).status,400);
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM dlo_source_offers").get().n,0);
 const res=await worker.fetch(await req(b,{nonce:"7".repeat(32),ts:at}),env);
 assert.deepEqual(await res.json(),{status:"accepted",candidates:1,proofs:0,held:1,retry:0});
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM dlo_relay_proofs").get().n,0);sql.close();
});
