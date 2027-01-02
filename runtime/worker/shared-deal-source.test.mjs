import {test} from "node:test";
import assert from "node:assert/strict";
import {sourceAgeMode,resolveOfferMarket,officialOfferGeo,TARGETS,normalizeOffer,exactOwnedChannel,collectOfficialSource,ingestSource,laneReady,proofForDestination,reserveLane,finalizeLane,backoffLane} from "./shared-deal-source.mjs";
const now=Date.parse("2027-01-01T09:00:00Z");
const merchant="https://jockey.in/item/42";
const cidLink=(cid,u=merchant)=>"https://linksredirect.com/?cid="+cid+"&url="+encodeURIComponent(u);
const row={id:99,campaign_id:1,campaign_name:"Jockey",title:"Cotton shirt https://evil.example/path",description:"Buy from @foreignbot",status:"live",created_at:"2027-01-01T08:00:00Z",updated_at:"2027-01-01T08:30:00Z",start_date:"2027-01-01",end_date:"2027-01-02",discount_price:299,percent_off:20,tracking_url:cidLink(900101)};
const options={now,normalizeMerchant:u=>new URL(u).hostname==="jockey.in"?new URL(u).href:null,classify:()=>({kind:"product",category:"Outfits & Fashion"})};
const owned=d=>({id:TARGETS[d].cid,category:""+({website:"Deal & Coupon Website",telegram:"Telegram",facebook:"Facebook Page"})[d],source_url:TARGETS[d].source,status:"approved"});
const resp=(data,status=200,headers={})=>new Response(JSON.stringify({data}),{status,headers});
test("one official source, exact Telegram owner and bounded GET-only offer list",async()=>{
 const calls=[];const r=await collectOfficialSource({...options,key:"MOCKKEY",fetchImpl:async(u,o)=>{
  const x=new URL(u);calls.push(x);assert.equal(x.origin,"https://developers.cuelinks.com");assert.equal(o.method,"GET");assert.equal(o.redirect,"error");assert.equal(o.headers.Authorization,"Token MOCKKEY");assert(o.signal instanceof AbortSignal);
  if(x.pathname.endsWith("/channels/900101"))return resp(owned("telegram"));
  assert.equal(x.searchParams.get("channel_id"),"900101");assert.equal(x.searchParams.get("per_page"),"50");
  return resp([row,row,{...row,id:990001},{...row,id:101,tracking_url:cidLink(900102)},{...row,id:102,tracking_url:cidLink(900101,"https://amazon.in/p")},{...row,id:103,tracking_url:cidLink(900101)+"&url="+encodeURIComponent(merchant)},{...row,id:104,end_date:"2026-12-31"}]);
 }});
 assert.equal(r.calls,2);assert.equal(r.offers.length,1);assert.equal(r.offers[0].merchant_url,merchant);assert.equal(r.offers[0].metadata.title,"Cotton shirt");assert.equal(r.offers[0].metadata.description,"Buy from");assert(!JSON.stringify(r).includes("linksredirect"));assert(!JSON.stringify(r).includes("MOCKKEY"));
});
test("pending/wrong owner and 429 fail closed without offer query",async()=>{
 for(const [body,status] of [[{...owned("telegram"),status:"pending"},200],[{...owned("telegram"),source_url:"https://t.me/other"},200],[{},429]]){let calls=0;
 const r=await collectOfficialSource({...options,key:"MOCKKEY",fetchImpl:async()=>{calls++;return resp(body,status,{"Retry-After":"120"});}});
 assert.equal(calls,1);assert.equal(r.offers.length,0);if(status===429){assert.equal(r.pause_ms,120000);assert.equal(r.http_status,429);}else{assert.equal(r.http_status,200);assert.equal(r.channel_proof.id_match,true);assert.equal(r.channel_proof.source_match,body.source_url===TARGETS.telegram.source);assert.equal(r.channel_proof.approval,body.status);assert(!JSON.stringify(r.channel_proof).includes("https:"));}
 }
});
test("every destination must have independent exact channel and verified link proof",async()=>{
 const source=await normalizeOffer(row,options);
 for(const destination of Object.keys(TARGETS)){
 const c=TARGETS[destination].cid;
 const args={destination,source,channel:owned(destination),campaign:{id:1,domain:"jockey.in",countries:[{iso:"IN"}],access_status:"approved"},conversion:{affiliated:true,campaign:{id:1},original_url:merchant,tracking_url:cidLink(c)},normalizeMerchant:options.normalizeMerchant,permits:()=>true,deliveryPolicy:()=>true};
 assert(proofForDestination(args,now));assert(!proofForDestination({...args,channel:{...args.channel,status:"pending"}},now));
 assert(!proofForDestination({...args,conversion:{...args.conversion,tracking_url:cidLink(c+1)}},now));
 assert(!proofForDestination({...args,conversion:{...args.conversion,tracking_url:cidLink(c,"https://jockey.in/item/other")}},now));
 assert(!proofForDestination({...args,conversion:{...args.conversion,affiliated:false}},now));
 assert(!proofForDestination({...args,deliveryPolicy:undefined},now));
 assert(!proofForDestination({...args,campaign:{...args.campaign,domain:"other.com"}},now));
 assert(!proofForDestination({...args,source:{...source,checked_ms:now-31*60000}},now));
 }
 assert(!exactOwnedChannel(owned("telegram"),"website"));
});
test("D1 fanout bounded, atomic reservation is destination-specific, ambiguous delivery retained and independent backoff",async()=>{
 const calls=[];const db={prepare(sql){return {bind(...args){const statement={sql,args};calls.push(statement);return {...statement,async run(){return {success:true,meta:{changes:1}};},async first(){return sql.includes("MAX(")?{blocked_until:0}:null;}};}};},async batch(statements){assert.equal(statements.length,4);return statements.map(()=>({success:true}));}};
 const source=await normalizeOffer(row,options);assert.equal(await ingestSource(db,[source]),1);
 assert.deepEqual(calls.slice(1,4).map(c=>c.args[0]),["website","telegram","facebook"]);
 assert.equal(await laneReady(db,"website",now),null);
 const args={destination:"website",source,channel:owned("website"),campaign:{id:1,domain:"jockey.in",countries:[{iso:"IN"}],access_status:"approved"},conversion:{affiliated:true,campaign:{id:1},original_url:merchant,tracking_url:cidLink(900102)},normalizeMerchant:options.normalizeMerchant,permits:()=>true,deliveryPolicy:()=>true};
 const reservation=await reserveLane(db,args,now);assert(reservation);assert(calls.at(-1).sql.includes("state='queued'"));assert(calls.at(-1).sql.includes("s.updated_ms=?"));
 assert(await finalizeLane(db,{destination:"website",offer_id:99,reservation}));assert.equal(calls.at(-1).args[0],"uncertain");
 assert(await backoffLane(db,"facebook","rate_limited",120000,now));assert.equal(calls.at(-1).args[0],"facebook");assert.equal(calls.at(-1).args[1],now+120000);
});

test("private source accepts reviewed restricted merchant metadata but all five require actual explicit approval",async()=>{
 const normMerchant=x=>new URL(x).href;
 for(const [name,domain] of [["Amazon","amazon.in"],["Flipkart","flipkart.com"],["Myntra","myntra.com"],["AJIO","ajio.com"],["Meesho","meesho.com"]]){
  const m="https://"+domain+"/item/42";
  const source=await normalizeOffer({...row,campaign_name:name,tracking_url:cidLink(900101,m)},{...options,normalizeMerchant:normMerchant});
  assert(source,name);assert.equal(source.merchant_url,m);
  for(const destination of Object.keys(TARGETS)){
   const conversion={affiliated:true,campaign:{id:1},original_url:m,tracking_url:cidLink(TARGETS[destination].cid,m)};
   const baseArgs={destination,source,channel:owned(destination),campaign:{id:1,name,domain,countries:[{iso:"IN"}],access_status:"open"},conversion,normalizeMerchant:normMerchant,permits:()=>true,deliveryPolicy:()=>true};
   assert(!proofForDestination(baseArgs,now),name+" "+destination+" open");
   assert(!proofForDestination({...baseArgs,campaign:{...baseArgs.campaign,access_status:"pending"}},now));
   assert.equal(proofForDestination({...baseArgs,campaign:{...baseArgs.campaign,access_status:"approved"}},now),name!=="AJIO"&&name!=="Meesho"&&!(name==="Myntra"&&destination==="telegram"),name+" "+destination+" approved");
  }
 }
});
test("decimal prices and official images only; timestamps and validity retained, stale or invalid data rejected",async()=>{
 const image="https://images.example.com/p.jpg",mapped=await normalizeOffer({...row,discount_price:"299.50",percent_off:"20.25",image_url:image},{...options,safeImageUrl:x=>x});
 assert.equal(mapped.metadata.discount_price,299.5);assert.equal(mapped.metadata.percent_off,20.25);assert.equal(mapped.metadata.image_url,image);
 assert.equal(mapped.created_ms,Date.parse(row.created_at));assert.equal(mapped.updated_ms,Date.parse(row.updated_at));assert.equal(mapped.valid_from,row.start_date);assert.equal(mapped.valid_until,row.end_date);
 for(const price of ["299 starting","₹299","2e2"," 299 ","1,299","299.123"]){const x=await normalizeOffer({...row,discount_price:price,image_url:image},options);assert.equal(x.metadata.discount_price,null);assert.equal(x.metadata.image_url,"");}
 assert.equal((await normalizeOffer({...row,image_url:"https://clnk.in/abc"},{...options,safeImageUrl:x=>x})).metadata.image_url,"");
 assert.equal(await normalizeOffer({...row,end_date:"2026-12-31"},options),null);
 assert.equal(await normalizeOffer({...row,updated_at:"2027-01-02T08:00:00Z"},options),null);
});

test("own channel 401 and transport failure expose fixed safe source diagnostics",async()=>{
 for(const status of [401,403,502]){const r=await collectOfficialSource({...options,key:"MOCKKEY",fetchImpl:async()=>resp({message:"https://private.example/ MOCKKEY"},status)});
 assert.equal(r.http_status,status);assert.equal(r.status,status===502?"source_unavailable":"auth_denied");assert.equal(r.channel_proof,null);assert(!JSON.stringify(r).includes("MOCKKEY"));}
});

test("one list from first approved exact channel: Telegram pending falls back to Website; wrong CID is rejected",async()=>{
 const calls=[];const r=await collectOfficialSource({...options,key:"MOCKKEY",sourceDestinations:["telegram","website","facebook"],fetchImpl:async(u,o)=>{
  const x=new URL(u);calls.push(x.pathname);assert.equal(o.method,"GET");
  if(x.pathname.endsWith("/channels/900101"))return resp({...owned("telegram"),status:"pending"});
  if(x.pathname.endsWith("/channels/900102"))return resp(owned("website"));
  assert(x.pathname.endsWith("/offers"));assert.equal(x.searchParams.get("channel_id"),"900102");
  return resp([{...row,tracking_url:cidLink(900102)},{...row,id:101,tracking_url:cidLink(900101)}]);
 }});
 assert.equal(r.status,"ok");assert.equal(r.source_destination,"website");assert.equal(r.offers.length,1);assert.equal(r.calls,3);
 assert.equal(r.source_checks[0].channel_proof.approval,"pending");assert.equal(r.source_checks[1].status,"approved");
 assert(!calls.some(x=>x.endsWith("/channels/900103")));assert(!JSON.stringify(r.source_checks).includes("https:"));
});
test("Facebook can be selected after channel-specific failures, but provider 401/429 stops fallback",async()=>{
 const r=await collectOfficialSource({...options,key:"MOCKKEY",sourceDestinations:["telegram","website","facebook"],fetchImpl:async(u)=>{
 const x=new URL(u);
 if(x.pathname.endsWith("/channels/900101"))return resp({},404);
 if(x.pathname.endsWith("/channels/900102"))return resp({...owned("website"),source_url:"https://incorrect.example.com/"});
 if(x.pathname.endsWith("/channels/900103"))return resp(owned("facebook"));
 assert.equal(x.searchParams.get("channel_id"),"900103");return resp([{...row,tracking_url:cidLink(900103)}]);
 }});
 assert.equal(r.source_destination,"facebook");assert.equal(r.calls,4);assert.equal(r.offers.length,1);assert.equal(r.source_checks[0].http_status,404);assert.equal(r.source_checks[1].channel_proof.source_match,false);
 for(const status of [401,429]){let calls=0;const h=await collectOfficialSource({...options,key:"MOCKKEY",sourceDestinations:["telegram","website","facebook"],fetchImpl:async()=>{calls++;return resp({},status);}});assert.equal(calls,1);assert.equal(h.status,status===401?"auth_denied":"rate_limited");assert.equal(h.source_destination,null);}
});

test("geo proof only IN/US, explicit currencies not payout, unknown multiple country hold",()=>{
 const c=iso=>({countries:iso.map(x=>({iso:x})),payout_currency:"INR"});
 assert.deepEqual(resolveOfferMarket(c(["IN"]),officialOfferGeo({currency:"INR"})),{market:"IN",region:"India",currency:"INR"});
 assert.deepEqual(resolveOfferMarket(c(["US"]),officialOfferGeo({currency_code:"USD"})),{market:"US",region:"USA",currency:"USD"});
 assert.deepEqual(resolveOfferMarket(c(["US"]),officialOfferGeo({discount_price:123,payout_currency:"INR"})),{market:"US",region:"USA",currency:""});
 assert.equal(resolveOfferMarket(c(["US"]),officialOfferGeo({currency:"INR"})).currency,"");
 assert.equal(resolveOfferMarket(c(["US","IN"]),officialOfferGeo({currency:"USD"})),null);
 assert.equal(resolveOfferMarket(c(["GB"]),officialOfferGeo({currency:"GBP"})),null);
 assert.equal(resolveOfferMarket({countries:[{id:252}]},{}),null);
 assert.equal(resolveOfferMarket(c(["IN","US"]),officialOfferGeo({country_iso:"US",country:{iso:"IN"}})),null);
 assert.equal(resolveOfferMarket(c(["IN","US"]),officialOfferGeo({country_iso:"US",currency:"USD"})).market,"US");
 assert.equal(resolveOfferMarket(c(["IN"]),officialOfferGeo({country_iso:"US",currency:"USD"})),null);
});
test("all three destination proofs independently hold unknown unsupported and ambiguous markets",async()=>{
 const source=await normalizeOffer(row,options);
 for(const destination of Object.keys(TARGETS)){
  const c=TARGETS[destination].cid, args={destination,source,channel:owned(destination),campaign:{id:1,domain:"jockey.in",access_status:"approved"},conversion:{affiliated:true,campaign:{id:1},original_url:merchant,tracking_url:cidLink(c)},normalizeMerchant:options.normalizeMerchant,permits:()=>true,deliveryPolicy:()=>true};
  for(const countries of [[],[{iso:"GB"}],[{iso:"IN"},{iso:"US"}],[{id:252}]])assert(!proofForDestination({...args,campaign:{...args.campaign,countries}},now));
  assert(proofForDestination({...args,campaign:{...args.campaign,countries:[{iso:"US"}]}},now));
 }
});

test("ongoing offers explicit opt-in, recent official update, no archive resurrection",async()=>{
 const older={...row,created_at:"2026-12-29T10:00:00Z",updated_at:"2026-12-31T10:00:00Z"};
 const source=await normalizeOffer(older,options);
 assert(source);assert.equal(sourceAgeMode(source,now,false),"");assert.equal(sourceAgeMode(source,now,true),"ongoing");
 assert.equal(sourceAgeMode({...source,updated_ms:now-8*86400000},now,true),"");
 assert.equal(sourceAgeMode({...source,updated_ms:now+1},now,true),"");
 assert.equal(sourceAgeMode(source,now,true,now+1),"");
 assert.equal(await normalizeOffer({...older,id:990001},options),null);
 const args={destination:"telegram",source,channel:owned("telegram"),campaign:{id:1,domain:"jockey.in",countries:[{iso:"IN"}],access_status:"approved"},conversion:{affiliated:true,campaign:{id:1},original_url:merchant,tracking_url:cidLink(900101)},normalizeMerchant:options.normalizeMerchant,permits:()=>true,deliveryPolicy:()=>true,activation:Date.parse("2027-01-01T08:30:00Z")};
 assert(!proofForDestination(args,now));assert(proofForDestination({...args,allowOngoing:true},now));
 assert(!proofForDestination({...args,allowOngoing:true,source:{...source,offer_id:990001}},now));
 assert(!proofForDestination({...args,allowOngoing:true,source:{...source,checked_ms:now-31*60000}},now));
});


test("global active feed reaches arbitrary pages with explicit next page, no campaign/market filter",async()=>{
 for(const [page,next] of [[1,2],[4,5],[80,null]]){
  const calls=[],r=await collectOfficialSource({...options,key:"MOCKKEY",page,marketDiscovery:true,fetchImpl:async(u)=>{
   const x=new URL(u);calls.push(x);if(x.pathname.endsWith("/channels/900101"))return resp(owned("telegram"));
   assert(x.pathname.endsWith("/offers"));assert.equal(x.searchParams.get("page"),String(page));assert.equal(x.searchParams.get("sort"),"id");assert.equal(x.searchParams.get("order"),"asc");assert(!x.searchParams.has("campaign_id"));assert(!x.searchParams.has("country_id"));assert.equal(x.searchParams.get("valid_on"),"2027-01-01");
   return new Response(JSON.stringify({data:[row,{...row,id:100,campaign_id:2}],meta:{next_page:next}}));
  }});
  assert.equal(r.status,"ok");assert.equal(r.next_page,next===null?1:next);assert.equal(r.offers.length,2);assert.equal(calls.length,2);
 }
});
test("provider 429 or invalid cursor metadata never advances the global feed",async()=>{
 for(const rate of [true,false]){const r=await collectOfficialSource({...options,key:"MOCKKEY",page:4,fetchImpl:async(u)=>{
  const x=new URL(u);if(x.pathname.endsWith("/channels/900101"))return resp(owned("telegram"));
  return rate?resp({},429):new Response(JSON.stringify({data:[row],meta:{next_page:999}}));
 }});
 assert.equal(r.offers.length,0);assert.equal(r.next_page,4);assert.equal(r.status,rate?"rate_limited":"invalid_response");}
});
