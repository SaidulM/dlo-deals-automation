// BEGIN GENERATED SHARED SOURCE (build-worker.mjs)
const sharedSource=(()=>{
// Dormant shared-source and lane-state helpers. Integration must supply the owner
// merchant/category policy and independently verified destination publisher gates.
const API="https://developers.cuelinks.com/pub_api/v3";
const TARGETS=Object.freeze({website:{cid:900102,source:"https://demo-shop.pages.dev/",categories:["website","blog","website blog","deal coupon website","deal and coupon website"]},telegram:{cid:900101,source:"https://t.me/DemoDealsChannel",categories:["telegram"]},facebook:{cid:900103,source:"https://www.facebook.com/profile.php?id=90010000000001",categories:["facebook","facebook page","social media"]}});
const DESTINATIONS=Object.keys(TARGETS);
const ARCHIVE=new Set([990001,990002,990003,990004,990005,990006,990007,990008,990009,990010,990011,990012,990013,990014]);
const CATEGORIES=new Set(["Beauty & Cosmetics","Jewelry","Electronics & Devices","Home Decor","Outfits & Fashion","Shoes & Footwear","Other Deals","Sales","Coupons"]);
const RESTRICTED=["amazon","flipkart","meesho","myntra","ajio"];
const DAY=86400000,CUTOFF=Date.parse("2027-01-01T00:00:00Z"),MAX_OFFERS=50,MAX_BODY=1000000;
const norm=s=>String(s||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const id=x=>Number.isSafeInteger(Number(x))&&Number(x)>0?Number(x):0;
const stamp=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(x)?Date.parse(x):NaN;
const date=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const today=n=>new Date(n).toISOString().slice(0,10);
function url(raw){try{if(typeof raw!=="string"||raw.length>3000||/[\x00-\x20\x7f\\]/.test(raw))return null;const u=new URL(raw);return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&/^[a-z0-9.-]+\.[a-z]{2,}$/.test(u.hostname)&&!u.hostname.endsWith(".")?u:null;}catch{return null;}}
function hostIs(h,d){return h===d||h.endsWith("."+d);}
function trackingMerchant(raw,cid,normalizeMerchant){
 const u=url(raw);if(!u||!["clnk.in","linksredirect.com"].some(d=>hostIs(u.hostname,d)))return null;
 if(u.searchParams.getAll("cid").length!==1||u.searchParams.get("cid")!==String(cid)||u.searchParams.getAll("url").length!==1)return null;
 const merchant=url(u.searchParams.get("url"));if(!merchant||typeof normalizeMerchant!=="function")return null;
 const clean=normalizeMerchant(merchant.href);return typeof clean==="string"&&url(clean)?.href===merchant.href?merchant.href:null;
}
function channelProof(raw,destination){
 const t=TARGETS[destination],approval=["approved","pending","rejected"].includes(raw?.status)?raw.status:"unknown";
 const proof={id_match:!!t&&id(raw?.id)===t.cid,approval,category_match:!!t&&t.categories.includes(norm(raw?.category)),source_match:false};
 if(!t)return proof;
 const u=url(raw?.source_url),e=url(t.source);if(!u||u.hash)return proof;
 if(destination==="website")proof.source_match=u.origin===e.origin&&u.pathname==="/"&&!u.search;
 else if(destination==="telegram")proof.source_match=u.origin===e.origin&&!u.search&&u.pathname.toLowerCase().replace(/\/$/,"")===e.pathname.toLowerCase();
 else proof.source_match=u.hostname.replace(/^www\./,"")==="facebook.com"&&u.pathname.replace(/\/$/,"")==="/profile.php"&&u.searchParams.getAll("id").length===1&&u.searchParams.get("id")===e.searchParams.get("id")&&[...u.searchParams.keys()].every(k=>k==="id");
 return proof;
}
function exactOwnedChannel(raw,destination){const p=channelProof(raw,destination);return p.id_match&&p.approval==="approved"&&p.category_match&&p.source_match;}
function copy(raw,max){return typeof raw==="string"?raw.replace(/<[^>]*>/g," ").replace(/(?:[a-z][a-z0-9+.-]*:\/\/|mailto:|www\.)[^\s]+/gi," ").replace(/(?:[\p{L}\p{N}_@+.-]+\.)+[\p{L}]{2,}(?:[^\s]*)?/gu," ").replace(/\B@[A-Za-z0-9_]{3,}/g," ").replace(/\s+/g," ").trim().slice(0,max):"";}
function numeric(x,max=10000000){
 // Cuelinks may encode price as a number or a decimal string; reject
 // formats containing qualifiers, currency symbols, separators or exponents.
 const value=typeof x==="number"?x:typeof x==="string"&&/^\d{1,8}(?:\.\d{1,2})?$/.test(x)?Number(x):NaN;
 return Number.isFinite(value)&&value>0&&value<=max?value:null;
}
function officialImage(raw,safeImageUrl){
 if(typeof safeImageUrl!=="function")return "";
 const source=raw.image_url??raw.image;if(typeof source!=="string"||!url(source)||["clnk.in","linksredirect.com","cuelinks.com"].some(d=>hostIs(url(source).hostname,d)))return "";
 const checked=safeImageUrl(source);return typeof checked==="string"&&url(checked)?.href===url(source)?.href?url(source).href:"";
}

/** Resolve a purchase market from official campaign geography and optional explicit offer geography.
 * Currency is item-level only, never a commission payout currency. Unknown/mismatched currency
 * suppresses price rather than inventing one.
 */
function resolveOfferMarket(campaign,metadata){
 const countries=campaign?.countries;
 if(!Array.isArray(countries)||!countries.length||countries.some(x=>typeof x?.iso!=="string"||!/^[A-Z]{2}$/.test(x.iso)))return null;
 const allowed=[...new Set(countries.map(x=>x.iso))],explicit=metadata?.offer_country;
 const market=explicit==null||explicit===""?(allowed.length===1?allowed[0]:""):explicit;
 if(!["IN","US"].includes(market)||!allowed.includes(market))return null;
 const currency=metadata?.item_currency===(market==="IN"?"INR":"USD")?metadata.item_currency:"";
 return {market,region:market==="IN"?"India":"USA",currency};
}
function officialOfferGeo(raw){
 const fields=[raw?.country_iso,raw?.country?.iso].filter(x=>x!=null&&x!=="");
 const currencies=[raw?.currency,raw?.currency_code].filter(x=>x!=null&&x!=="");
 return {offer_country:fields.length?(fields.every(x=>typeof x==="string"&&x===fields[0]&&/^[A-Z]{2}$/.test(x))?fields[0]:"invalid"):"",
 item_currency:currencies.length&&currencies.every(x=>typeof x==="string"&&x===currencies[0]&&/^(INR|USD)$/.test(x))?currencies[0]:""};
}

async function hashMerchant(raw){const u=new URL(raw);u.hash="";for(const k of [...u.searchParams.keys()])if(/^(?:utm_(?:source|medium|campaign|content|term)|fbclid|gclid)$/i.test(k))u.searchParams.delete(k);u.searchParams.sort();const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(u.href));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");}
/**
 * @typedef {Object} NormalizeOptions
 * @property {number} [now]
 * @property {(url: string) => (string|null)} [normalizeMerchant]
 * @property {(offer: any) => ({kind:string,category:string}|null)} [classify]
 * @property {(url: string) => string} [safeImageUrl]
 * @property {string} [sourceDestination]
 */
/** @param {any} raw @param {NormalizeOptions} [options] */
async function normalizeOffer(raw,{now=Date.now(),normalizeMerchant,classify,safeImageUrl,sourceDestination="telegram"}={}){
 const oid=id(raw?.id),campaign=id(raw?.campaign_id),created=stamp(raw?.created_at),updated=stamp(raw?.updated_at);
 if(!oid||!campaign||ARCHIVE.has(oid)||raw.status!=="live"||!date(raw.start_date)||!date(raw.end_date)||raw.start_date>today(now)||raw.end_date<today(now)||raw.start_date>raw.end_date||!Number.isFinite(created)||!Number.isFinite(updated)||created>updated||updated>now)return null;
 const target=TARGETS[sourceDestination];if(!target)return null;
 const merchant=trackingMerchant(raw.tracking_url,target.cid,normalizeMerchant);
 if(!merchant||typeof classify!=="function")return null;
 // Existing Worker classifiers must determine physical item versus coupon.
 const type=classify(raw,merchant);if(!type||!["product","coupon","sale"].includes(type.kind)||!CATEGORIES.has(type.category)||((type.kind==="coupon")!==(type.category==="Coupons"))||((type.kind==="sale")!==(type.category==="Sales")))return null;
 const code=raw.coupon_code;if(code!=null&&code!==""&&(typeof code!=="string"||!/^[A-Za-z0-9](?:[A-Za-z0-9_.+% -]{0,78}[A-Za-z0-9_.+%-])?$/.test(code)||type.kind!=="coupon"))return null;
 const title=copy(raw.title,250),store=copy(raw.campaign_name,100);if(!title||!store)return null;
 const metadata={title,store,category:type.category,kind:type.kind,description:copy(raw.description||raw.terms,500),terms:copy(raw.terms,600),coupon_code:type.kind==="coupon"?(code||""):"",discount_price:type.kind==="product"?numeric(raw.discount_price):null,original_price:type.kind==="product"?numeric(raw.original_price):null,percent_off:numeric(raw.percent_off,99.99),region:"unverified",...officialOfferGeo(raw),image_url:officialImage(raw,safeImageUrl),source_created_at:raw.created_at,source_updated_at:raw.updated_at};
 // The raw merchant URL is internal only; no tracking wrapper or credentials persisted.
 return {offer_id:oid,campaign_id:campaign,merchant_url:merchant,merchant_key:await hashMerchant(merchant),metadata,created_ms:created,updated_ms:updated,checked_ms:now,valid_from:raw.start_date,valid_until:raw.end_date};
}
async function readJson(r){
 if(Number(r.headers.get("content-length"))>MAX_BODY||!r.body)return null;
 const reader=r.body.getReader(),decoder=new TextDecoder();let text="",n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>MAX_BODY){await reader.cancel();return null;}text+=decoder.decode(value,{stream:true});}return JSON.parse(text+decoder.decode());}catch{return null;}finally{reader.releaseLock();}
}
function retryMs(raw,now){const value=Number(raw);if(raw&&Number.isFinite(value)&&value>=0)return Math.min(DAY,Math.max(60000,value*1000));const t=Date.parse(raw||"");return Number.isFinite(t)?Math.min(DAY,Math.max(60000,t-now)):300000;}
/**
 * @typedef {NormalizeOptions & {key?: string,fetchImpl?: typeof fetch,page?:number,sourceDestinations?:string[],marketDiscovery?:boolean}} SourceOptions
 */
/** @param {SourceOptions} [options] */
async function collectOfficialSource({key,now=Date.now(),fetchImpl=fetch,normalizeMerchant,classify,safeImageUrl,page=1,sourceDestinations=["telegram"],marketDiscovery=false}={}){
 const result={status:"configuration_required",calls:0,scanned:0,offers:[],pause_ms:0,http_status:null,channel_proof:null,source_destination:null,source_checks:[],discovery_market:"",discovery_campaign_count:0,page,next_page:page};
 if(typeof key!=="string"||!key.trim()||typeof classify!=="function"||typeof normalizeMerchant!=="function"||!Number.isInteger(page)||page<1||page>10000||!Array.isArray(sourceDestinations)||!sourceDestinations.length||sourceDestinations.length>3||sourceDestinations.some(x=>!DESTINATIONS.includes(x))||new Set(sourceDestinations).size!==sourceDestinations.length)return result;
 async function get(path,params={},withMeta=false){
  result.calls++;
  try{const q=new URLSearchParams(params);const r=await fetchImpl(API+path+(q.size?"?"+q:""),{method:"GET",redirect:"error",signal:AbortSignal.timeout(5000),headers:{Authorization:"Token "+key,Accept:"application/json"}});
   result.http_status=Number.isInteger(r.status)?r.status:null;
   if(!r.ok){result.status=r.status===429?"rate_limited":r.status===401||r.status===403?"auth_denied":"source_unavailable";result.pause_ms=r.status===429?retryMs(r.headers.get("Retry-After"),now):r.status===401||r.status===403?DAY:300000;return null;}
   const payload=await readJson(r),data=payload?.data;if(data==null){result.status="invalid_response";return null;}return withMeta?payload:data;
  }catch{result.status="source_unavailable";result.pause_ms=300000;return null;}
 }
 // Offers are global metadata. Choose the first exact approved owned source
 // channel; only the selected channel's attribution wrapper is accepted.
 let selected=null;
 for(const destination of sourceDestinations){
  result.status="source_unavailable";result.http_status=null;result.pause_ms=0;
  const owned=await get("/channels/"+TARGETS[destination].cid);
  const proof=owned?channelProof(owned,destination):null;if(proof)result.channel_proof=proof;
  result.source_checks.push({destination,http_status:result.http_status,status:owned?(exactOwnedChannel(owned,destination)?"approved":"channel_unverified"):result.status,channel_proof:proof});
  if(result.status==="auth_denied"||result.status==="rate_limited")return result;
  if(owned&&exactOwnedChannel(owned,destination)){selected=destination;result.channel_proof=proof;break;}
 }
 if(!selected){if(result.source_checks.some(x=>x.channel_proof)){result.status="source_channel_unverified";result.pause_ms=3600000;}else if(!result.pause_ms)result.pause_ms=300000;return result;}
 result.source_destination=selected;
 // Global active feed is primary; stable ID ordering and durable page cursor
 // scan the whole feed without a brand, campaign, country or recency filter.
 const payload=await get("/offers",{channel_id:String(TARGETS[selected].cid),valid_on:today(now),sort:"id",order:"asc",per_page:String(MAX_OFFERS),page:String(page)},true);
 const rows=payload?.data;if(!Array.isArray(rows)||rows.length>MAX_OFFERS)return result;
 const meta=payload?.meta;
 if(meta&&Object.hasOwn(meta,"next_page")){
   const next=meta.next_page;
   if(next!==null&&(!Number.isSafeInteger(next)||next!==page+1||next>10000)){result.status="invalid_response";return result;}
   result.next_page=next===null?1:next;
 }else result.next_page=rows.length===MAX_OFFERS&&page<10000?page+1:1;
 const seen=new Set();result.scanned=Math.min(rows.length,MAX_OFFERS);
 for(const row of rows.slice(0,MAX_OFFERS)){
  const clean=await normalizeOffer(row,{now,normalizeMerchant,classify,safeImageUrl,sourceDestination:selected});
  if(clean&&!seen.has(clean.offer_id)){seen.add(clean.offer_id);result.offers.push(clean);}
 }
 result.status="ok";return result;
}
// D1 batch is atomic. Up to 50 source upserts plus three set-based lane fanout statements.
// Do not re-open reserved/published/uncertain or recreate archived IDs.
async function ingestSource(db,offers){
 if(!db?.batch||!db?.prepare||!Array.isArray(offers)||offers.length>MAX_OFFERS)throw Error("source storage unavailable");
 const sql="INSERT INTO dlo_source_offers(offer_id,campaign_id,merchant_key,merchant_url,metadata_json,created_ms,updated_ms,checked_ms,valid_from,valid_until) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(offer_id) DO UPDATE SET campaign_id=excluded.campaign_id,merchant_key=excluded.merchant_key,merchant_url=excluded.merchant_url,metadata_json=excluded.metadata_json,updated_ms=excluded.updated_ms,checked_ms=excluded.checked_ms,valid_from=excluded.valid_from,valid_until=excluded.valid_until WHERE dlo_source_offers.created_ms=excluded.created_ms AND dlo_source_offers.merchant_key=excluded.merchant_key AND dlo_source_offers.campaign_id=excluded.campaign_id AND (excluded.updated_ms>dlo_source_offers.updated_ms OR excluded.updated_ms=dlo_source_offers.updated_ms AND (excluded.metadata_json=dlo_source_offers.metadata_json OR (json_type(dlo_source_offers.metadata_json,'$.offer_country') IS NULL AND json_type(dlo_source_offers.metadata_json,'$.item_currency') IS NULL AND json_type(dlo_source_offers.metadata_json,'$.original_price') IS NULL AND json_remove(excluded.metadata_json,'$.offer_country','$.item_currency','$.original_price')=dlo_source_offers.metadata_json)) AND excluded.valid_from=dlo_source_offers.valid_from AND excluded.valid_until=dlo_source_offers.valid_until AND excluded.merchant_url=dlo_source_offers.merchant_url) AND excluded.checked_ms>dlo_source_offers.checked_ms";
 const rows=offers.filter(x=>x&&id(x.offer_id)&&!ARCHIVE.has(x.offer_id)&&id(x.campaign_id)&&/^[a-f0-9]{64}$/.test(x.merchant_key)&&url(x.merchant_url)&&!["clnk.in","linksredirect.com","cuelinks.com"].some(d=>hostIs(url(x.merchant_url).hostname,d))&&x.metadata&&date(x.valid_from)&&date(x.valid_until));
 if(!rows.length)return 0;
 const statements=rows.map(x=>db.prepare(sql).bind(x.offer_id,x.campaign_id,x.merchant_key,x.merchant_url,JSON.stringify(x.metadata),x.created_ms,x.updated_ms,x.checked_ms,x.valid_from,x.valid_until));
 const placeholders=rows.map(()=>"?").join(",");
 for(const lane of DESTINATIONS)statements.push(db.prepare("INSERT OR IGNORE INTO dlo_lane_jobs(destination,offer_id,merchant_key) SELECT ?,offer_id,merchant_key FROM dlo_source_offers WHERE offer_id IN ("+placeholders+")").bind(lane,...rows.map(x=>x.offer_id)));
 const out=await db.batch(statements);if(!Array.isArray(out)||out.some(x=>x?.success!==true))throw Error("source storage failed");return rows.length;
}
async function sourceCursor(db){
 const row=await db.prepare("SELECT page FROM dlo_source_cursor WHERE id=1").first();
 if(!Number.isSafeInteger(row?.page)||row.page<1||row.page>10000)throw Error("source cursor unavailable");
 return row.page;
}
async function advanceSourceCursor(db,expected,next){
 if(!Number.isSafeInteger(expected)||!Number.isSafeInteger(next)||expected<1||next<1||expected>10000||next>10000||!(next===1||next===expected+1))return false;
 const r=await db.prepare("UPDATE dlo_source_cursor SET page=? WHERE id=1 AND page=?").bind(next,expected).run();
 return r?.success===true&&r.meta?.changes===1;
}
async function sourceReady(db,now=Date.now()){
 const health=await db.prepare("SELECT MAX(next_attempt_ms) AS blocked_until FROM dlo_lane_health WHERE destination IN ('source','cuelinks')").first();
 return !(Number(health?.blocked_until)>now);
}
async function destinationReady(db,destination,now=Date.now()){
 if(!DESTINATIONS.includes(destination))return false;
 const health=await db.prepare("SELECT MAX(next_attempt_ms) AS blocked_until FROM dlo_lane_health WHERE destination IN (?, 'cuelinks')").bind(destination).first();
 return !(Number(health?.blocked_until)>now);
}
function sourceAgeMode(source,now=Date.now(),allowOngoing=false,activation=CUTOFF){
 const created=source?.created_ms,updated=source?.updated_ms;
 if(!Number.isFinite(created)||!Number.isFinite(updated)||!Number.isFinite(activation)||activation>now||created>updated||updated>now)return "";
 if(created>=CUTOFF&&created>activation&&created>=now-DAY)return "live";
 return allowOngoing?"ongoing":"";
}
async function laneReady(db,destination,now=Date.now(),allowOngoing=false){
 if(!await destinationReady(db,destination,now))return null;
 // Older offers may be discovered privately but cannot leak into production lanes.
 // Existing per-destination timestamp policy must still be checked immediately before conversion.
 const row=await db.prepare("SELECT s.*,j.destination FROM dlo_lane_jobs j JOIN dlo_source_offers s ON s.offer_id=j.offer_id WHERE j.destination=? AND j.state='queued' AND j.next_attempt_ms<=? AND ((s.created_ms>=? AND s.created_ms>=?) OR ?=1) AND s.valid_from<=? AND s.valid_until>=? AND NOT EXISTS (SELECT 1 FROM dlo_lane_jobs r WHERE r.destination=j.destination AND r.merchant_key=j.merchant_key AND r.state IN ('reserved','published','uncertain')) ORDER BY j.next_attempt_ms ASC,s.offer_id ASC LIMIT 1").bind(destination,now,CUTOFF,now-DAY,allowOngoing?1:0,today(now),today(now)).first();
 if(!row)return null;try{const metadata=JSON.parse(row.metadata_json);return {...row,metadata};}catch{return null;}
}
function campaignDomainMatches(c,merchant){
 const domain=typeof c?.domain==="string"&&c.domain.includes("://")?url(c.domain):url("https://"+String(c?.domain||""));
 const m=url(merchant);return !!domain&&!!m&&hostIs(m.hostname,domain.hostname.replace(/^www\./,""));
}
function restrictedFamily(source,campaign){
 const host=url(source?.merchant_url)?.hostname||"",domainRaw=String(campaign?.domain||""),domain=(url(domainRaw.includes("://")?domainRaw:"https://"+domainRaw)?.hostname)||"";
 const names=norm([campaign?.name,campaign?.campaign_name,source?.metadata?.store].filter(Boolean).join(" "));
 for(const name of RESTRICTED){
  const domains=name==="amazon"?["amazon.in","amazon.com","amazon.co.uk","amazon.ca","amazon.de","amazon.ae","amazon.sg","amazon.com.au","amazon.fr","amazon.it","amazon.es","amazon.co.jp","amazon.com.br","amazon.com.mx"]:[name+".com",name+".in"];
  if(domains.some(d=>hostIs(host,d)||hostIs(domain,d))||new RegExp("\\b"+name+"\\b").test(names))return name;
 }
 return "";
}
function restrictedPolicy(source,campaign,destination){
 const family=restrictedFamily(source,campaign);
 if(!family)return true;
 // Owner says these five may become eligible only with explicit independent
 // account approval. Current previous API/media prohibitions still take priority.
 if(campaign.access_status!=="approved"||family==="ajio")return false;
 if(destination==="telegram"&&["myntra","meesho"].includes(family))return false;
 // Existing Worker excludes automatic Meesho offers (deep-link restrictions):
 // never substitute its homepage for an official product link.
 if(family==="meesho")return false;
 return true;
}
function proofForDestination({destination,source,channel,campaign,conversion,normalizeMerchant,permits,deliveryPolicy,allowOngoing=false,activation=CUTOFF},now=Date.now()){
 const t=TARGETS[destination];if(!t||!source||!exactOwnedChannel(channel,destination)||!id(source.offer_id)||ARCHIVE.has(Number(source.offer_id))||!sourceAgeMode(source,now,allowOngoing,activation)||!Number.isFinite(source.checked_ms)||source.checked_ms>now||source.checked_ms<now-30*60000||!date(source.valid_from)||!date(source.valid_until)||source.valid_from>today(now)||source.valid_until<today(now)||!url(source.merchant_url)||!id(campaign?.id)||id(campaign.id)!==id(source.campaign_id)||!campaignDomainMatches(campaign,source.merchant_url)||!resolveOfferMarket(campaign,source.metadata)||!["approved","open"].includes(campaign.access_status)||!restrictedPolicy(source,campaign,destination)||typeof permits!=="function"||!permits(campaign,destination,source.merchant_url,source.metadata)||typeof deliveryPolicy!=="function"||!deliveryPolicy(destination,source))return false;
 // No native overlap assertion is built in. Integration must explicitly prove
 // source partition before enabling Telegram; Meta permission and owner hold likewise.
 return conversion?.affiliated===true&&id(conversion.campaign?.id)===id(source.campaign_id)&&url(conversion.original_url)?.href===source.merchant_url&&trackingMerchant(conversion.tracking_url,t.cid,normalizeMerchant)===source.merchant_url;
}
async function reserveLane(db,args,now=Date.now()){
 if(!proofForDestination(args,now))return null;
 const {destination,source}=args,reservation=crypto.randomUUID();
 const relayGate=args.requireRelay===true?" AND EXISTS (SELECT 1 FROM dlo_relay_proofs p WHERE p.destination=dlo_lane_jobs.destination AND p.offer_id=dlo_lane_jobs.offer_id AND p.merchant_key=dlo_lane_jobs.merchant_key AND p.campaign_id=? AND p.updated_ms=? AND p.checked_ms=? AND p.expires_ms>? AND NOT EXISTS(SELECT 1 FROM dlo_relay_holds h WHERE h.destination=p.destination AND h.offer_id=p.offer_id AND h.campaign_id=p.campaign_id AND h.merchant_key=p.merchant_key AND h.updated_ms=p.updated_ms AND h.checked_ms>=p.checked_ms))":"";
 try{
  const result=await db.prepare("UPDATE dlo_lane_jobs SET state='reserved',reservation_id=?,reason='' WHERE destination=? AND offer_id=? AND merchant_key=? AND state='queued' AND next_attempt_ms<=? AND NOT EXISTS (SELECT 1 FROM dlo_lane_health WHERE destination IN (?, 'cuelinks') AND next_attempt_ms>?) AND EXISTS (SELECT 1 FROM dlo_source_offers s WHERE s.offer_id=dlo_lane_jobs.offer_id AND s.merchant_key=dlo_lane_jobs.merchant_key AND s.updated_ms=? AND s.checked_ms=?)"+relayGate).bind(reservation,destination,source.offer_id,source.merchant_key,now,destination,now,source.updated_ms,source.checked_ms,...(args.requireRelay===true?[source.campaign_id,source.updated_ms,source.checked_ms,now]:[])).run();
  return result?.success===true&&result.meta?.changes===1?reservation:null;
 }catch{return null;}
}
async function finalizeLane(db,{destination,offer_id,reservation,providerReceipt}){
 if(!DESTINATIONS.includes(destination)||!id(offer_id)||typeof reservation!=="string")return false;
 const receipt=typeof providerReceipt==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(providerReceipt)?providerReceipt:"";
 // Never release an ambiguous result for automatic re-send.
 const r=await db.prepare("UPDATE dlo_lane_jobs SET state=?,receipt_id=?,reason=? WHERE destination=? AND offer_id=? AND reservation_id=? AND state='reserved'").bind(receipt?"published":"uncertain",receipt||null,receipt?"":"delivery_uncertain",destination,offer_id,reservation).run();
 return r?.success===true&&r.meta?.changes===1;
}
const REASONS=new Set(["rate_limited","auth_denied","source_unavailable","channel_unverified","campaign_unverified","publisher_hold","commission_unverified","transient_error"]);
async function deferLaneOffer(db,destination,offerId,reason,waitMs,now=Date.now()){
 if(!DESTINATIONS.includes(destination)||!id(offerId)||!REASONS.has(reason))return false;
 const deadline=now+Math.min(DAY,Math.max(60000,Number.isFinite(waitMs)?waitMs:300000));
 const r=await db.prepare("UPDATE dlo_lane_jobs SET next_attempt_ms=MAX(next_attempt_ms,?),reason=? WHERE destination=? AND offer_id=? AND state='queued'").bind(deadline,reason,destination,offerId).run();
 return r?.success===true;
}
async function backoffLane(db,destination,reason,waitMs,now=Date.now()){
 if(![...DESTINATIONS,"source","cuelinks"].includes(destination)||!REASONS.has(reason))throw Error("invalid lane backoff");
 const delay=Math.min(DAY,Math.max(60000,Number.isFinite(waitMs)?waitMs:300000));
 const r=await db.prepare("INSERT INTO dlo_lane_health(destination,next_attempt_ms,failures,reason) VALUES(?,?,1,?) ON CONFLICT(destination) DO UPDATE SET next_attempt_ms=MAX(dlo_lane_health.next_attempt_ms,excluded.next_attempt_ms),failures=MIN(1000,dlo_lane_health.failures+1),reason=excluded.reason").bind(destination,now+delay,reason).run();
 return r?.success===true;
}
return {sourceAgeMode,resolveOfferMarket,officialOfferGeo,campaignDomainMatches,TARGETS,normalizeOffer,exactOwnedChannel,channelProof,collectOfficialSource,ingestSource,sourceCursor,advanceSourceCursor,sourceReady,destinationReady,laneReady,proofForDestination,reserveLane,finalizeLane,deferLaneOffer,backoffLane};
})();
const commissionPolicy=(()=>{
// Pure eligibility gate; does not convert links, calculate earnings or authorize publication.
const norm = v => typeof v === "string" ? v.trim().toLowerCase().replace(/\s+/g, " ") : "";
const decimal = "(?:[0-9]+(?:\\.[0-9]+)?|\\.[0-9]+)";
const single = new RegExp("^(" + decimal + ")%?$");
const range = new RegExp("^(" + decimal + ")%?\\s*[-–]\\s*(" + decimal + ")%$");
const excluded = /\b(?:exclu\w*|ineligible|non[- ]?payable|not\s+(?:eligible|allowed|payable|commissionable|applicable)|no\s+(?:commission|payout)|zero\s+(?:commission|payout))\b/i;
const perSale = v => ["cps", "per sale"].includes(norm(v));
const hold = reason => ({ eligible: false, reason });
const allow = scope => ({ eligible: true, reason: "POSITIVE_CPS_RATE", scope });

function positiveRate(value) {
  if (typeof value === "number") return Number.isFinite(value) && value > 0;
  if (typeof value !== "string" || value.length > 80) return false;
  const s = value.trim();
  const a = s.match(single), b = s.match(range);
  if (a) {
    const n = Number(a[1]);
    return Number.isFinite(n) && n > 0 && (!s.endsWith('%') || n <= 100);
  }
  if (b) {
    const lo = Number(b[1]), hi = Number(b[2]);
    return Number.isFinite(lo) && Number.isFinite(hi) && lo > 0 && hi >= lo && hi <= 100;
  }
  return false;
}

// campaign must be the fresh Get Campaign data object, not list summary or deal metadata.
// Product/category and applicable terms must have independently verified evidence.
/** @param {{campaign?: any, verifiedCategory?: string, applicableTermsVerified?: boolean, requestedCurrency?: string}} [options] */
function positiveCuelinksCommission({ campaign, verifiedCategory, applicableTermsVerified = false, requestedCurrency = "" } = {}) {
  if (!campaign || typeof campaign !== "object" || Array.isArray(campaign)) return hold("CAMPAIGN_DETAIL_REQUIRED");
  if (!["open", "approved"].includes(norm(campaign.access_status))) return hold("CAMPAIGN_ACCESS_NOT_APPROVED");
  const absent=v=>v==null||v==="";
  if (campaign.campaign_type !== "CPS" || (!absent(campaign.payout_type) && !perSale(campaign.payout_type))) return hold("NOT_CPS");
  if (campaign.payout_currency !== "INR" && !(absent(campaign.payout_currency)&&requestedCurrency==="INR")) return hold("PAYOUT_CURRENCY_UNKNOWN");
  if (applicableTermsVerified !== true) return hold("APPLICABLE_TERMS_UNVERIFIED");
  const rows = campaign.payout_categories;
  if (!Array.isArray(rows)) return hold("CATEGORY_BREAKDOWN_UNVERIFIED");
  // A structured exclusion is not safely assignable by this helper; hold instead of overmatching.
  if (excluded.test(String(campaign.payout ?? ""))) return hold("PAYOUT_EXCLUSION");
  if (!rows.length) return positiveRate(campaign.payout) ? allow("campaign") : hold("CAMPAIGN_PAYOUT_NOT_POSITIVE");
  if (rows.some(r => !r || typeof r !== "object" || Array.isArray(r) ||
      !norm(r.name) || typeof r.is_header !== "boolean")) return hold("CATEGORY_BREAKDOWN_MALFORMED");
  if (rows.some(r => excluded.test(r.name) || excluded.test(String(r.payout ?? "")))) return hold("CATEGORY_EXCLUSION");
  const category = norm(verifiedCategory);
  // Only an explicitly unrelated, flat, known zero category may be ignored.
  // Unknown rates, header/customer segments, exclusions and contradictory rows stay held.
  const zeroRate=v=>typeof v==="number"?v===0:typeof v==="string"&&/^0+(?:\.0+)?%?$/.test(v.trim());
  const unrelatedZero=rows.every(r=>r.is_header===false&&perSale(r.payout_type)&&(positiveRate(r.payout)||zeroRate(r.payout)))&&new Set(rows.map(r=>norm(r.name))).size===rows.length&&!!category&&rows.some(r=>norm(r.name)===category&&positiveRate(r.payout))&&rows.every(r=>!/\b(?:all|other|default|general|new|repeat|existing|customer|user|orders?|sales?)\b/i.test(r.name));
  if(rows.some(r=>r.is_header===false&&(!perSale(r.payout_type)||!positiveRate(r.payout)))&&!unrelatedZero)return hold("MIXED_OR_UNKNOWN_CATEGORY_RATES");
  const rates=rows.filter(r=>r.is_header===false), labels=rates.map(r=>norm(r.name)).sort().join("|");
  const completeCustomerSplit=["new user|repeat user","new customer|repeat customer","existing customer|new customer","existing user|new user"].includes(labels)&&rows.filter(r=>r.is_header).every(r=>["customer type","user type","customer","user"].includes(norm(r.name)));
  if(!category||!rates.some(r=>norm(r.name)===category)){
    if(completeCustomerSplit&&positiveRate(campaign.payout))return allow("all_customer_types");
    return hold("VERIFIED_CATEGORY_REQUIRED");
  }
  const matches = rates.filter(r => norm(r.name) === category);
  if (matches.length !== 1) return hold("CATEGORY_NOT_UNAMBIGUOUS");
  const row = matches[0];
  if (!perSale(row.payout_type) || !positiveRate(row.payout)) return hold("CATEGORY_PAYOUT_NOT_POSITIVE");
  // An explicitly zero aggregate conflicts with an otherwise positive matched row.
  const aggregate = typeof campaign.payout === "number" || typeof campaign.payout === "string"
    ? String(campaign.payout).trim() : "";
  if (/^0+(?:\.0+)?%?$/.test(aggregate)) return hold("CAMPAIGN_PAYOUT_CONTRADICTION");
  return allow("category");
}

const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])])) : value;
async function digest(value) {
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(canonical(value))));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
}
async function commissionEvidenceFingerprint(campaign,offer) {
  // Bind the full detail payloads; any provider revision invalidates review, including fine print.
  return digest({campaign,offer});
}
const MAX_REVIEW_AGE=7*86400000;
function commissionReviews(raw) {
  try { if(typeof raw!=="string"||raw.length>50000)return {}; const x=JSON.parse(raw);return x&&typeof x==="object"&&!Array.isArray(x)?x:{}; }catch{return {};}
}
function commissionProofCurrent(proof,reviews,destination,offerId,campaignId,now=Date.now()) {
  if(!proof||!["website","telegram","facebook"].includes(destination)||!Number.isFinite(now))return false;
  if(proof.mode==="automatic")return /^[a-f0-9]{64}$/.test(proof.fingerprint||"")&&Number.isSafeInteger(proof.checkedAt)&&proof.checkedAt<=now&&now-proof.checkedAt<=MAX_REVIEW_AGE&&proof.destination===destination&&String(proof.offerId)===String(offerId)&&String(proof.campaignId)===String(campaignId);
  const r=reviews?.[destination+":"+String(offerId)];
  return !!r&&r.termsVerified===true&&String(r.campaignId)===String(campaignId)&&
    /^[a-f0-9]{64}$/.test(r.fingerprint||"")&&r.fingerprint===proof.fingerprint&&
    Number.isSafeInteger(r.reviewedAt)&&r.reviewedAt===proof.reviewedAt&&r.reviewedAt<=now&&now-r.reviewedAt<=MAX_REVIEW_AGE&&
    (r.verifiedCategory||"")===(proof.verifiedCategory||"");
}
// Strict deterministic automation: only explicit empty or unrestricted terms, never infer
// meaningful fine print from HTML. Unknown text stays held for an exact review.
function unqualifiedTerms(value,html=false,offerCode="") {
  if(value===null&&!html)return true;
  if(typeof value!=="string"||value.length>5000)return false;
  let v=value;
  if(html)v=v.replace(/<\/(?:p|div|li|ul|ol)>|<br\s*\/?\s*>/gi,"\n").replace(/<\/?(?:p|div|span|b|strong|em|i|li|ul|ol)\s*>/gi,"").replace(/&nbsp;|&#160;/gi," ");
  if(/[<>]/.test(v))return false;
  const neutral=["","no restrictions","no restrictions.","none","no additional restrictions","no additional restrictions."];
  const rules=[
    /^(?:organic promotions?|organic traffic|organic social media|social media(?: promotions?| traffic)?|telegram(?: promotions?| traffic)?) (?:is |are )?(?:allowed|permitted|accepted)[.]?$/,
    /^(?:social media|telegram)(?:\s*[-:]\s*|\s+)(?:allowed|permitted)[.]?$/,
    /^(?:organic promotions?|organic social media|social media(?: promotions?| traffic)?|telegram(?: promotions?| traffic)?) (?:can be promoted|is supported|are supported)[.]?$/,
    /^(?:no commission|commission (?:is )?not payable) (?:on|for) (?:cancelled|canceled|returned) (?:or (?:cancelled|canceled|returned) )?orders[.]?$/,
    /^(?:cancelled|canceled|returned) (?:or (?:cancelled|canceled|returned) )?orders (?:are not eligible for commission|will be rejected|are not payable)[.]?$/,
    /^commission (?:is )?payable (?:only )?on (?:successful|completed|valid) (?:sales|purchases|orders)[.]?$/,
    /^tracking\s*[-:]\s*(?:online|online\s*\/\s*offline)[.]?$/,
    /^(?:reseller|bulk buying|reseller and bulk buying|reseller\/bulk buying) (?:is|are) (?:not allowed|prohibited)[.]?$/,
    /^(?:only coupons (?:listed|available|provided) on cuelinks (?:are allowed|can be promoted)|coupons must be (?:from cuelinks|provided by cuelinks|from cuelinks or the merchant))[.]?$/,
    /^(?:ppc|paid ads|brand bidding|meta ads|facebook ads|ppc and brand bidding|ppc\/meta ads\/brand bidding) (?:is|are) (?:not allowed|prohibited)[.]?$/,
    /^(?:minimum|min\.?) (?:order|purchase|cart|basket)(?: value| amount)?(?: of| is|:)?\s*(?:rs\.?|inr|usd|₹|\$)?\s*[0-9]+(?:[.,][0-9]+)*[.]?$/,
    /^(?:valid|available) (?:while stocks last|until stocks last)[.]?$/,
    /^(?:while stocks last|subject to availability|check (?:current )?(?:price|stock|availability) (?:at checkout|with the retailer))[.]?$/,
    /^(?:fraud|malpractice|fraud and malpractice|fraud\/malpractice) (?:will not be paid|is not payable|are not payable)[.]?$/
  ];
  return v.split(/\s*;\s*|\n+|\.\s+/).map(x=>x.trim()).filter(Boolean).every(raw=>{
    const line=norm(raw);
    if(neutral.includes(line)||rules.some(rule=>rule.test(line)))return true;
    if(!html&&typeof offerCode==="string"&&/^[A-Za-z0-9](?:[A-Za-z0-9_.+% -]{0,78}[A-Za-z0-9_.+%-])?$/.test(offerCode)){
      const match=raw.match(/^(?:use|apply|enter|redeem)\s+(?:(?:coupon|promo|discount)\s+)?(?:code\s+)?["']?([A-Za-z0-9][A-Za-z0-9_.+% -]{0,79}?)["']?\s+(?:at|during)\s+checkout[.]?$/i);
      if(match&&match[1]===offerCode)return true;
    }
    return false;
  });
}
function automaticCategory(offer) {
  if(/\b(?:site[ -]?wide|store[ -]?wide|all (?:products|orders|items)|entire (?:store|range|collection))\b/i.test([offer.title,offer.description,offer.terms].filter(Boolean).join(" ")))return "";
  const rows=offer.categories;
  return Array.isArray(rows)&&rows.length===1&&Number.isSafeInteger(rows[0]?.id)&&typeof rows[0]?.name==="string"?rows[0].name:"";
}
function automaticTerms(campaign,offer){
  // Official fields are required, including explicit nullable offer terms. Unknown free
  // text, promotion exclusions, restricted product copy and hidden HTML fail closed.
  if(!unqualifiedTerms(campaign.important_info_html,true)||!Object.hasOwn(offer,"terms")||!unqualifiedTerms(offer.terms,false,offer.offer_type==="coupon"?offer.coupon_code:""))return false;
  const copy=[offer.title,offer.description].filter(x=>typeof x==="string").join(" ");
  return !excluded.test(copy)&&!/\b(?:selected|except|only|specific|restricted|subject to|not valid|limited to)\b/i.test(copy);
}

async function reviewedPositiveCommission({campaign,offer,destination,reviews,now=Date.now()}) {
  if(!campaign||!offer||!Number.isSafeInteger(Number(offer.id))||Number(offer.id)<=0||
    String(campaign.id)!==String(offer.campaign_id))return null;
  const r=reviews?.[destination+":"+String(offer.id)];
  if(automaticTerms(campaign,offer)&&positiveCuelinksCommission({campaign,verifiedCategory:automaticCategory(offer),applicableTermsVerified:true,requestedCurrency:"INR"}).eligible){
    return {mode:"automatic",fingerprint:await commissionEvidenceFingerprint(campaign,offer),checkedAt:now,destination,offerId:offer.id,campaignId:campaign.id};
  }
  if(!r||r.termsVerified!==true)return null;
  const proof={fingerprint:await commissionEvidenceFingerprint(campaign,offer),reviewedAt:r.reviewedAt,verifiedCategory:r.verifiedCategory||""};
  if(!commissionProofCurrent(proof,reviews,destination,offer.id,campaign.id,now))return null;
  const decision=positiveCuelinksCommission({campaign,verifiedCategory:r.verifiedCategory,applicableTermsVerified:true,requestedCurrency:"INR"});
  return decision.eligible?proof:null;
}

return {positiveCuelinksCommission,commissionEvidenceFingerprint,commissionReviews,commissionProofCurrent,reviewedPositiveCommission};
})();
const sourceRelay=(()=>{
// Dormant signed server-to-server relay. Do not mount until owner-approved integration.
// No provider calls, publication, conversion, dynamic SQL or arbitrary endpoint access.
const {TARGETS,normalizeOffer,exactOwnedChannel,channelProof,resolveOfferMarket,campaignDomainMatches,proofForDestination,ingestSource}=sharedSource;
const PATH="/internal/dlo/source", MAX_BYTES=128*1024, MAX_ITEMS=8, AUTH_WINDOW=300000, PROOF_WINDOW=30*60000;
const enc=new TextEncoder(),hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,"0")).join("");
const fromHex=x=>Uint8Array.from(x.match(/../g)||[],n=>parseInt(n,16));
const object=x=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const only=(x,keys)=>object(x)&&Object.keys(x).every(k=>keys.includes(k));
const integer=x=>Number.isSafeInteger(x)&&x>0;
const string=(x,max)=>typeof x==="string"&&x.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(x);
const enumDestination=x=>Object.hasOwn(TARGETS,x);
const keyOK=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const json=(status,code,extra={})=>new Response(JSON.stringify({status:code,...extra}),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
async function hash(body){return hex(await crypto.subtle.digest("SHA-256",body));}
async function cryptoKey(secret){return crypto.subtle.importKey("raw",fromHex(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);}
async function signedText(path,ts,nonce,body){return enc.encode("DLO-RELAY-V1\nPOST\n"+path+"\n"+ts+"\n"+nonce+"\n"+await hash(body));}
/** Caller signing primitive; never log secret, body, header values or signature. */
async function signRelayHeaders(secret,path,body,now=Date.now(),nonce=hex(crypto.getRandomValues(new Uint8Array(16)))){
 if(!keyOK(secret)||!/^\/internal\/dlo\/(?:source|receipt)$/.test(path)||!Number.isSafeInteger(now)||!/^\d{13}$/.test(String(now))||!/^[a-f0-9]{32}$/.test(nonce)||typeof body!=="string"||enc.encode(body).length>MAX_BYTES)throw Error("relay signing configuration");
 const bytes=enc.encode(body),ts=String(now),sig=hex(await crypto.subtle.sign("HMAC",await cryptoKey(secret),await signedText(path,ts,nonce,bytes)));
 return {"Content-Type":"application/json","X-DLO-Timestamp":ts,"X-DLO-Nonce":nonce,"X-DLO-Signature":sig};
}
async function boundedBytes(request){
 if(!request.body||Number(request.headers.get("content-length"))>MAX_BYTES)return null;
 const reader=request.body.getReader(),chunks=[];let count=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;count+=value.byteLength;if(count>MAX_BYTES){await reader.cancel();return null;}chunks.push(value);}const out=new Uint8Array(count);let off=0;for(const bytes of chunks){out.set(bytes,off);off+=bytes.length;}return out;}catch{return null;}finally{reader.releaseLock();}
}
/** One-use nonce persisted in D1 before accepting any schema or data. Separate scopes use different keys. */
async function authenticateRelayRequest(request,{path,secret,db,now=Date.now()}={}){
 if(!keyOK(secret)||!db?.prepare||!Number.isSafeInteger(now))return {status:"configuration_required"};
 const u=new URL(request.url);if(u.pathname!==path||u.search||u.hash||request.method!=="POST"||request.headers.get("content-type")!=="application/json"||request.headers.has("content-encoding"))return {status:"invalid_request"};
 const ts=request.headers.get("x-dlo-timestamp")||"",nonce=request.headers.get("x-dlo-nonce")||"",sig=request.headers.get("x-dlo-signature")||"";
 if(!/^\d{13}$/.test(ts)||Number(ts)>now+60000||Number(ts)<now-AUTH_WINDOW||!/^[a-f0-9]{32}$/.test(nonce)||!/^[a-f0-9]{64}$/.test(sig))return {status:"authentication_required"};
 const bytes=await boundedBytes(request);if(!bytes)return {status:"invalid_request"};
 try{
  if(!await crypto.subtle.verify("HMAC",await cryptoKey(secret),fromHex(sig),await signedText(path,ts,nonce,bytes)))return {status:"authentication_required"};
  // Claim before parsing payload. Expired nonces may be purged independently, but
  // only after the entire authentication window has closed.
  const claim=await db.prepare("INSERT OR IGNORE INTO dlo_relay_nonces(scope,nonce,expires_ms) VALUES(?,?,?)").bind(path,nonce,now+2*AUTH_WINDOW).run();
  if(claim?.success!==true||claim.meta?.changes!==1)return {status:"replay_or_storage_hold"};
  const body=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));return {status:"ok",body,signed_ms:Number(ts)};
 }catch{return {status:"invalid_request"};}
}
const channelKeys=["id","category","status","source_url"];
const offerKeys=["id","campaign_id","campaign_name","title","description","terms","offer_type","coupon_code","categories","tracking_url","status","start_date","end_date","created_at","updated_at","discount_price","original_price","percent_off","currency","currency_code","country_iso","country","image_url","image"];
const campaignKeys=["id","name","campaign_name","domain","url","campaign_type","access_status","countries","categories","deeplink_allowed","social_media_publishers_allowed","media","platforms","payout_type","payout","payout_currency","payout_categories","important_info_html"];
function channelShape(c){return only(c,channelKeys)&&integer(c.id)&&string(c.category,100)&&string(c.status,30)&&string(c.source_url,300);}
function listShape(a){return Array.isArray(a)&&a.length<=64&&a.every(x=>string(x,100));}
function mediaShape(x){return only(x,["allowed","disallowed"])&&listShape(x.allowed)&&listShape(x.disallowed);}
function offerShape(o){
 if(!only(o,offerKeys)||!integer(o.id)||!integer(o.campaign_id)||!string(o.title,500)||!string(o.campaign_name,200)||!string(o.tracking_url,3000))return false;
 if(["description","terms","offer_type","coupon_code","status","start_date","end_date","created_at","updated_at","currency","currency_code","country_iso","image_url","image"].some(k=>o[k]!=null&&!string(o[k],k==="description"||k==="terms"?2000:k==="image_url"||k==="image"?3000:200)))return false;
 if(["discount_price","original_price","percent_off"].some(k=>o[k]!=null&&!(typeof o[k]==="number"&&Number.isFinite(o[k])||typeof o[k]==="string"&&/^\d{1,8}(?:\.\d{1,2})?$/.test(o[k]))))return false;
 if(o.country!=null&&(!only(o.country,["iso"])||!string(o.country.iso,2)))return false;
 return o.categories==null||Array.isArray(o.categories)&&o.categories.length<=24&&o.categories.every(x=>only(x,["id","name"])&&integer(x.id)&&string(x.name,100));
}
function campaignShape(c){
 if(!only(c,campaignKeys)||!integer(c.id)||!string(c.domain,300)||!string(c.name||c.campaign_name,200)||c.campaign_type!=="CPS"||!["approved","open"].includes(c.access_status)||!mediaShape(c.media)||!mediaShape(c.platforms)||c.deeplink_allowed!==true)return false;
 if(c.important_info_html!=null&&!string(c.important_info_html,12000))return false;
 if(["name","campaign_name","url","payout_type","payout_currency"].some(k=>c[k]!=null&&!string(c[k],k==="url"?3000:200))||c.payout!=null&&!(typeof c.payout==="number"&&Number.isFinite(c.payout)||string(c.payout,150))||c.social_media_publishers_allowed!=null&&typeof c.social_media_publishers_allowed!=="boolean")return false;
 if(c.categories!=null&&!(Array.isArray(c.categories)&&c.categories.length<=24&&c.categories.every(x=>only(x,["id","name"])&&integer(x.id)&&string(x.name,150))))return false;
 return Array.isArray(c.countries)&&c.countries.length<=40&&c.countries.every(x=>only(x,["id","iso","name"])&&string(x.iso,2)&&(x.id==null||integer(x.id))&&(x.name==null||string(x.name,150)))&&
 (c.payout_categories==null||Array.isArray(c.payout_categories)&&c.payout_categories.length<=100&&c.payout_categories.every(x=>only(x,["id","name","payout","payout_type","is_header","category_id"])&&string(x.name||"",180)&&(x.id==null||integer(x.id))&&(x.category_id==null||integer(x.category_id))&&(x.is_header==null||typeof x.is_header==="boolean")&&[x.payout,x.payout_type].every(v=>v==null||typeof v==="number"&&Number.isFinite(v)||string(v,150))));
}
function conversionShape(c){return only(c,["affiliated","original_url","tracking_url","campaign"])&&c.affiliated===true&&string(c.original_url,3000)&&string(c.tracking_url,3000)&&only(c.campaign,["id"])&&integer(c.campaign.id);}
function sameSource(a,b){return a&&b&&a.offer_id===b.offer_id&&a.campaign_id===b.campaign_id&&a.merchant_url===b.merchant_url&&a.merchant_key===b.merchant_key&&a.created_ms===b.created_ms&&a.updated_ms===b.updated_ms&&a.valid_from===b.valid_from&&a.valid_until===b.valid_until&&JSON.stringify(a.metadata)===JSON.stringify(b.metadata);}
// Validate identity independently of runtime policy. A wrong CID, source, merchant,
 // or raw offer revision is malformed evidence, not a retryable policy hold.
function canonical(x){return Array.isArray(x)?x.map(canonical):object(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;}
function sameRawOffer(a,b){const {tracking_url:_a,...left}=a,{tracking_url:_b,...right}=b;return JSON.stringify(canonical(left))===JSON.stringify(canonical(right));}
function exactProofIdentity(p,source,raw,detail,normalizeMerchant){
 const channel=channelProof(p.channel,p.destination);
 if(!channel.id_match||!channel.category_match||!channel.source_match||!sameSource(source,detail)||!sameRawOffer(raw,p.offer)||p.conversion.campaign.id!==source.campaign_id)return false;
 try{
  const u=new URL(p.conversion.tracking_url),original=new URL(p.conversion.original_url);
  return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&["clnk.in","linksredirect.com"].some(d=>u.hostname===d||u.hostname.endsWith("."+d))&&u.searchParams.getAll("cid").length===1&&u.searchParams.get("cid")===String(TARGETS[p.destination].cid)&&u.searchParams.getAll("url").length===1&&original.href===source.merchant_url&&u.searchParams.get("url")===source.merchant_url&&normalizeMerchant(original.href)===source.merchant_url;
 }catch{return false;}
}
async function policyReason(p,c,source,{commissionEligible,permits,deliveryPolicy,normalizeOptions,allowOngoing,activationFor,now}){
 try{
  if(!exactOwnedChannel(p.channel,p.destination))return "channel_unverified";
  if(await commissionEligible(c,source.metadata,p.offer,p.destination,now)!==true)return "commission_hold";
  if(await permits(c,p.destination,source.merchant_url,source.metadata,p.offer)!==true)return "media_hold";
  if(await deliveryPolicy(p.destination,source)!==true)return "publisher_hold";
  if(!proofForDestination({destination:p.destination,source,channel:p.channel,campaign:c,conversion:p.conversion,normalizeMerchant:normalizeOptions.normalizeMerchant,permits:()=>true,deliveryPolicy:()=>true,allowOngoing,activation:activationFor(p.destination)},now))return "policy_hold";
  return null;
 }catch{return "policy_unavailable";}
}
async function persistHold(db,source,destination,reason,now){
 // Only a current exact source revision may hold its lane. No receipts rewritten.
 const out=await db.prepare("INSERT INTO dlo_relay_holds(destination,offer_id,campaign_id,merchant_key,updated_ms,checked_ms,reason,retry_after_ms,expires_ms) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM dlo_source_offers WHERE offer_id=? AND campaign_id=? AND merchant_key=? AND updated_ms=? AND checked_ms=? AND metadata_json=?) ON CONFLICT(destination,offer_id) DO UPDATE SET campaign_id=excluded.campaign_id,merchant_key=excluded.merchant_key,updated_ms=excluded.updated_ms,checked_ms=excluded.checked_ms,reason=excluded.reason,retry_after_ms=excluded.retry_after_ms,expires_ms=excluded.expires_ms WHERE excluded.checked_ms>=dlo_relay_holds.checked_ms").bind(destination,source.offer_id,source.campaign_id,source.merchant_key,source.updated_ms,source.checked_ms,reason,now+PROOF_WINDOW,now+24*60*60000,source.offer_id,source.campaign_id,source.merchant_key,source.updated_ms,source.checked_ms,JSON.stringify(source.metadata)).run();
 if(out?.success!==true)throw Error("hold storage failed");
 return out.meta?.changes===1;
}
async function persistProof(db,source,proof,campaign,now){
 // Private proof table, tied atomically to exact stored source revision and identity;
 // caller cannot add a proof for a row discarded by the source upsert.
 const result=await db.prepare("INSERT INTO dlo_relay_proofs(destination,offer_id,campaign_id,merchant_key,updated_ms,checked_ms,expires_ms,channel_id,affiliate_url,policy_json) SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM dlo_source_offers WHERE offer_id=? AND campaign_id=? AND merchant_key=? AND updated_ms=? AND checked_ms=? AND metadata_json=?) AND NOT EXISTS (SELECT 1 FROM dlo_relay_holds WHERE destination=? AND offer_id=? AND campaign_id=? AND merchant_key=? AND updated_ms=? AND checked_ms>=?) ON CONFLICT(destination,offer_id) DO UPDATE SET campaign_id=excluded.campaign_id,merchant_key=excluded.merchant_key,updated_ms=excluded.updated_ms,checked_ms=excluded.checked_ms,expires_ms=excluded.expires_ms,channel_id=excluded.channel_id,affiliate_url=excluded.affiliate_url,policy_json=excluded.policy_json WHERE excluded.checked_ms>dlo_relay_proofs.checked_ms").bind(proof.destination,source.offer_id,source.campaign_id,source.merchant_key,source.updated_ms,source.checked_ms,Math.min(source.checked_ms+PROOF_WINDOW,now+PROOF_WINDOW),TARGETS[proof.destination].cid,proof.conversion.tracking_url,JSON.stringify({campaign,channel:proof.channel,offer:proof.offer}),source.offer_id,source.campaign_id,source.merchant_key,source.updated_ms,source.checked_ms,JSON.stringify(source.metadata),proof.destination,source.offer_id,source.campaign_id,source.merchant_key,source.updated_ms,source.checked_ms).run();
 if(result?.success!==true)throw Error("proof storage failed");
 return result.meta?.changes===1;
}
/**
 * Dormant endpoint: receiver must supply exact reviewed classifiers, campaign
 * payable/media policy, and destination enablement policy. Neither signed sender
 * nor request fields control runtime enablement. Never deliver from this module.
 */
async function handleSourceRelay(request,{enabled=false,secret,db,normalizeOptions,commissionEligible,permits,deliveryPolicy,allowOngoing=false,activationFor=()=>Date.parse("2027-01-01T00:00:00Z"),now=Date.now()}={}){
 if(enabled!==true)return json(404,"not_found");
 if(!db?.batch||!db?.prepare||!normalizeOptions||typeof normalizeOptions.normalizeMerchant!=="function"||typeof normalizeOptions.classify!=="function"||typeof commissionEligible!=="function"||typeof permits!=="function"||typeof deliveryPolicy!=="function")return json(503,"configuration_required");
 const auth=await authenticateRelayRequest(request,{path:PATH,secret,db,now});
 if(auth.status!=="ok")return json(auth.status==="authentication_required"?401:auth.status==="configuration_required"?503:auth.status==="replay_or_storage_hold"?409:400,auth.status);
 const b=auth.body;
 if(!only(b,["version","source_destination","source_channel","fetched_ms","candidates"])||b.version!==1||!enumDestination(b.source_destination)||!channelShape(b.source_channel)||!exactOwnedChannel(b.source_channel,b.source_destination)||!Number.isSafeInteger(b.fetched_ms)||b.fetched_ms>auth.signed_ms||b.fetched_ms>now||b.fetched_ms<now-AUTH_WINDOW||!Array.isArray(b.candidates)||b.candidates.length>MAX_ITEMS)return json(400,"invalid_envelope");
 const validated=[],seen=new Set();
 try{
  for(const c of b.candidates){
   if(!only(c,["offer","campaign","proofs"])||!offerShape(c.offer)||!campaignShape(c.campaign)||c.campaign.id!==c.offer.campaign_id||seen.has(c.offer.id)||!Array.isArray(c.proofs)||c.proofs.length>3)return json(400,"invalid_candidate");
   const source=await normalizeOffer(c.offer,{...normalizeOptions,now:b.fetched_ms,sourceDestination:b.source_destination});
   if(!source||!campaignDomainMatches(c.campaign,source.merchant_url)||!resolveOfferMarket(c.campaign,source.metadata)||await commissionEligible(c.campaign,source.metadata,c.offer,b.source_destination,now)!==true)return json(400,"candidate_unverified");
   seen.add(source.offer_id);
   const destinations=new Set(),proofs=[];
   for(const p of c.proofs){
    if(!only(p,["destination","channel","offer","conversion"])||!enumDestination(p.destination)||destinations.has(p.destination)||!channelShape(p.channel)||!offerShape(p.offer)||!conversionShape(p.conversion))return json(400,"invalid_proof");
    const detail=await normalizeOffer(p.offer,{...normalizeOptions,now:b.fetched_ms,sourceDestination:p.destination});
    if(!exactProofIdentity(p,source,c.offer,detail,normalizeOptions.normalizeMerchant))return json(400,"destination_proof_unverified");
    const reason=await policyReason(p,c.campaign,source,{commissionEligible,permits,deliveryPolicy,normalizeOptions,allowOngoing,activationFor,now});
    destinations.add(p.destination);proofs.push({proof:p,reason});
   }
   validated.push({source,proofs,campaign:c.campaign});
  }
  const accepted=await ingestSource(db,validated.map(x=>x.source));let proofCount=0,held=0,retry=0;
  for(const x of validated)for(const {proof,reason} of x.proofs){
   if(reason){if(await persistHold(db,x.source,proof.destination,reason,now))held++;else retry++;}
   else if(await persistProof(db,x.source,proof,x.campaign,now))proofCount++;else retry++;
  }
  // A missing write is not acknowledged as successful; sender must retain cursor.
  // Holds are revisited on the next bounded full feed sweep. No delivery from relay.
  await db.prepare("DELETE FROM dlo_relay_nonces WHERE expires_ms<?").bind(now).run();
  await db.prepare("DELETE FROM dlo_relay_holds WHERE expires_ms<?").bind(now).run();
  return json(200,"accepted",{candidates:accepted,proofs:proofCount,held,retry});
 }catch{return json(503,"storage_or_policy_hold");}
}
/** Read a private proof only for exact current source identity/revision. Consumer
 * must additionally verify enabled destination, activation, receipt and campaign policy
 * from signed evidence. Never expose result on a public route or send from this helper. */
async function loadRelayProof(db,destination,source,{normalizeMerchant,commissionEligible,permits,deliveryPolicy,allowOngoing=false,activation=Date.parse("2027-01-01T00:00:00Z"),now=Date.now()}={}){
 if(typeof normalizeMerchant!=="function"||typeof commissionEligible!=="function"||typeof permits!=="function"||typeof deliveryPolicy!=="function")return null;
 if(!enumDestination(destination)||!source||!integer(source.offer_id)||!integer(source.campaign_id)||!Number.isSafeInteger(source.updated_ms)||!Number.isSafeInteger(source.checked_ms)||!keyOK(source.merchant_key)||source.checked_ms>now||source.checked_ms<now-PROOF_WINDOW)return null;
 try{
  const row=await db.prepare("SELECT p.channel_id,p.affiliate_url,p.expires_ms,p.policy_json FROM dlo_relay_proofs p JOIN dlo_source_offers s ON s.offer_id=p.offer_id AND s.campaign_id=p.campaign_id AND s.merchant_key=p.merchant_key AND s.updated_ms=p.updated_ms AND s.checked_ms=p.checked_ms WHERE p.destination=? AND p.offer_id=? AND p.campaign_id=? AND p.merchant_key=? AND p.updated_ms=? AND p.checked_ms=? AND p.expires_ms>=? AND NOT EXISTS (SELECT 1 FROM dlo_relay_holds h WHERE h.destination=p.destination AND h.offer_id=p.offer_id AND h.campaign_id=p.campaign_id AND h.merchant_key=p.merchant_key AND h.updated_ms=p.updated_ms AND h.checked_ms>=p.checked_ms)").bind(destination,source.offer_id,source.campaign_id,source.merchant_key,source.updated_ms,source.checked_ms,now).first();
  if(row?.channel_id!==TARGETS[destination].cid||!string(row.affiliate_url,3000)||!Number.isSafeInteger(row.expires_ms)||row.expires_ms<=now||row.expires_ms>source.checked_ms+PROOF_WINDOW)return null;
  const u=new URL(row.affiliate_url);if(u.protocol!=="https:"||u.username||u.password||u.port||!["clnk.in","linksredirect.com"].some(d=>u.hostname===d||u.hostname.endsWith("."+d))||u.searchParams.getAll("cid").length!==1||u.searchParams.get("cid")!==String(row.channel_id)||u.searchParams.getAll("url").length!==1||u.searchParams.get("url")!==source.merchant_url)return null;
  const evidence=JSON.parse(row.policy_json);
  if(!only(evidence,["campaign","channel","offer"])||!campaignShape(evidence.campaign)||!channelShape(evidence.channel)||!offerShape(evidence.offer)||evidence.offer.id!==source.offer_id||evidence.offer.campaign_id!==source.campaign_id||Date.parse(evidence.offer.created_at)!==source.created_ms||Date.parse(evidence.offer.updated_at)!==source.updated_ms||evidence.offer.start_date!==source.valid_from||evidence.offer.end_date!==source.valid_until||await commissionEligible(evidence.campaign,source.metadata,evidence.offer,destination,now)!==true)return null;
  const conversion={affiliated:true,original_url:source.merchant_url,tracking_url:row.affiliate_url,campaign:{id:source.campaign_id}};
  const media=await permits(evidence.campaign,destination,source.merchant_url,source.metadata,evidence.offer),enabled=await deliveryPolicy(destination,source);
  if(media!==true||enabled!==true||!proofForDestination({destination,source,channel:evidence.channel,campaign:evidence.campaign,conversion,normalizeMerchant,permits:()=>media===true,deliveryPolicy:()=>enabled===true,allowOngoing,activation},now))return null;
  return {channel_id:row.channel_id,affiliate_url:row.affiliate_url,expires_ms:row.expires_ms,campaign:evidence.campaign,channel:evidence.channel,offer:evidence.offer,conversion};
 }catch{return null;}
}

return {handleSourceRelay,loadRelayProof};
})();
const facebookRanking=(()=>{
// Pure Facebook candidate ranking. No I/O, publication, reservation or authority.
const CATEGORIES = new Set([
  "Beauty & Cosmetics", "Jewelry", "Electronics & Devices",
  "Home Decor", "Outfits & Fashion", "Shoes & Footwear",
]);
const LOCAL_CURRENCY = { IN: "INR", US: "USD" };
const MAX_PROOF_AGE_MS = 30 * 60_000;
const MAX_FACEBOOK_RANK_CANDIDATES = 20;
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
function rankFacebookCandidates(candidates, { now, limit = 3 } = {}) {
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

return {rankFacebookCandidates};
})();
const facebookPublisher=(()=>{
const {reviewedPositiveCommission}=commissionPolicy;
const {resolveOfferMarket,officialOfferGeo,sourceAgeMode}=sharedSource;
// DLO Facebook publisher: independently gated, explicit opt-in, no scheduler/HTTP routes.
// No imports; compatible with Workers and Node. Never emit raw responses or credentials.
const FB_CUE_CHANNEL_ID = 900103;
const FB_SOURCE_URL = "https://www.facebook.com/profile.php?id=90010000000001";
const FB_API = "https://developers.cuelinks.com/pub_api/v3";
const FB_GRAPH = "https://graph.facebook.com";
const FB_STORES=["amazon.in","flipkart.com","myntra.com","ajio.com","meesho.com","nykaa.com","tatacliq.com","croma.com","reliancedigital.in","bigbasket.com","jiomart.com","snapdeal.com","firstcry.com","mamaearth.in","sugarcosmetics.com","earthrhythm.com","mycosiq.com","boat-lifestyle.com","gonoise.com","lenskart.com","freecultr.com","chumbak.com","mydesignation.com","beardo.in","jockey.in","thesirona.com","sirona.co.in"];
const FB_ARCHIVED = new Set([990001,990002,990003,990004,990005,990006,990007,990008,990009,990010,990011,990012,990013,990014]);
const FB_CUTOFF = Date.parse("2027-01-01T00:00:00Z");
const FB_DAY = 86400000, FB_HOUR = 3600000;
const fbInt = x => Number.isSafeInteger(x) && x > 0;
const fbId = x => typeof x==="string" && /^[1-9]\d{4,24}$/.test(x);
const fbExactDay=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const fbTime=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(x)?Date.parse(x):NaN;
const fbList=(a)=>Array.isArray(a)&&a.every(x=>typeof x==="string")?a.map(x=>x.trim().toLowerCase()):null;
function fbSafeURL(value) {
 try {
  if(typeof value!=="string"||value.length>3000||/[\x00-\x20\x7f\\]/.test(value))return null;
  const u=new URL(value);
  return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&!u.hash&&u.hostname.includes(".")&&!u.hostname.startsWith("[")&&!/^[\d.]+$/.test(u.hostname)&&!/\.(?:local|internal|localhost|test|invalid|example|onion|home|lan)$/.test(u.hostname)&&!u.hostname.endsWith(".")?u:null;
 }catch{return null;}
}
function fbSource(value){
 const u=fbSafeURL(value);
 return !!u&&["facebook.com","www.facebook.com"].includes(u.hostname)&&u.pathname==="/profile.php"&&[...u.searchParams.keys()].length===1&&u.searchParams.get("id")==="90010000000001";
}
const fbHostIs=(host,domain)=>host===domain||host.endsWith("."+domain);
// Same merchant host allowlist and URL normalization as the existing upstream Worker.
function fbMerchantURL(value,cfg={}){
 const u=fbSafeURL(value);
 if(!u||["linksredirect.com","clnk.in","cuelinks.com"].some(h=>fbHostIs(u.hostname,h)))return null;
 const extra=String(cfg.merchantHosts||"").split(",").map(x=>x.trim().toLowerCase()).filter(x=>/^[a-z0-9.-]+\.[a-z]{2,}$/.test(x)&&fbSafeURL("https://"+x));
 return cfg.officialSource===true||[...FB_STORES,...extra].some(h=>fbHostIs(u.hostname,h))?u.href:null;
}
function fbProductIdentity(raw){
 const u=new URL(raw);
 for(const k of [...u.searchParams.keys()])if(/^(?:utm_(?:source|medium|campaign|content|term)|fbclid|gclid)$/i.test(k))u.searchParams.delete(k);
 u.searchParams.sort();return u.href;
}
function fbRestrictedMerchant(raw,c={}){
 const host=fbSafeURL(raw)?.hostname||"",domain=String(c.domain||"").toLowerCase();
 const names=[c.name,c.campaign_name].filter(Boolean).join(" ").toLowerCase();
 for(const name of ["amazon","flipkart","myntra","ajio","meesho"]){
  const domains=name==="amazon"?["amazon.in","amazon.com","amazon.co.uk","amazon.ca","amazon.de","amazon.ae","amazon.sg","amazon.com.au","amazon.fr","amazon.it","amazon.es","amazon.co.jp","amazon.com.br","amazon.com.mx"]:[name+".com",name+".in"];
  if(domains.some(d=>fbHostIs(host,d)||fbHostIs(domain,d))||new RegExp("\\b"+name+"\\b").test(names))return name;
 }
 return "";
}
function fbPinnedTracking(value,merchant,cfg){
 const u=fbSafeURL(value);
 if(!u||!["linksredirect.com","clnk.in"].some(h=>u.hostname===h||u.hostname.endsWith("."+h)))return false;
 const cid=u.searchParams.getAll("cid"),targets=u.searchParams.getAll("url");
 return cid.length===1&&cid[0]===String(FB_CUE_CHANNEL_ID)&&targets.length===1&&fbMerchantURL(targets[0],cfg)===merchant;
}
function fbMerchantFromTracking(value,cfg){
 const u=fbSafeURL(value);if(!u)return null;
 const merchant=fbMerchantURL(u.searchParams.get("url"),cfg);
 if(!merchant)return null;
 return fbPinnedTracking(value,merchant,cfg)?merchant:null;
}
async function fbHash(value){const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");}
function fbClean(x,max){
 if(typeof x!=="string"||/[\u0000-\u001f\u007f<>]/.test(x)||/(?:[a-z][a-z0-9+.-]*:\/\/|mailto:|www\.|(?:[\p{L}\p{N}_@+.-]+\.)+[\p{L}]{2,}|(?:^|\s)@[A-Za-z0-9_]+)/iu.test(x))return "";
 return x.trim().slice(0,max);
}
async function facebookTermsFingerprint(c){
 // Exact fields; a change invalidates manually reviewed terms. No contents persisted by this module.
 // Only policy-relevant fields are included, not an unrelated API refresh timestamp.
 const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
 return fbHash(JSON.stringify(stable({id:c.id,name:c.name,url:c.url,domain:c.domain,campaign_type:c.campaign_type,access_status:c.access_status,deeplink_allowed:c.deeplink_allowed,social_media_publishers_allowed:c.social_media_publishers_allowed,media:c.media,platforms:c.platforms,important_info_html:c.important_info_html,payout_categories:c.payout_categories,payout:c.payout,payout_type:c.payout_type,payout_currency:c.payout_currency,countries:c.countries,categories:c.categories})));
}
function fbReviewAllowed(c,merchant,kind,review,now,cfg){
 const media=fbList(c.media?.allowed),denied=fbList(c.media?.disallowed),platforms=fbList(c.platforms?.allowed),platformDenied=fbList(c.platforms?.disallowed);
 const kindTag=kind==="coupon"?"coupons":"deals",domain=String(c.domain||"").toLowerCase(),u=fbSafeURL(fbMerchantURL(merchant,cfg));
 const fbPositive=["facebook","facebook organic","organic facebook","social media"];
 if(!u||!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(domain)||!(u.hostname===domain||u.hostname.endsWith("."+domain)))return false;
 // Preserve already-known API/social/deep-link restrictions; never infer special exceptions.
 const restricted=fbRestrictedMerchant(merchant,c);
 if(["ajio","meesho"].includes(restricted)||restricted&&c.access_status!=="approved")return false;
 if(!["approved","open"].includes(c.access_status)||c.campaign_type!=="CPS"||c.social_media_publishers_allowed!==true||c.deeplink_allowed!==true)return false;
 if(!media||!denied||!platforms||!platformDenied||!media.includes(kindTag)||!media.some(x=>fbPositive.includes(x)))return false;
 if(denied.some(x=>[kindTag,kindTag.slice(0,-1)].includes(x)||/\b(?:facebook|social media|social networking|api|all)\b/i.test(x)))return false;
 if(!platforms.some(x=>["web","mobile web","desktop web"].includes(x))||platformDenied.some(x=>["web","mobile web","desktop web","all"].includes(x)))return false;
 if(typeof c.important_info_html!=="string")return false;
 return true;
}
function fbOffer(o,candidate,now,start,cfg){
 const day=new Date(now).toISOString().slice(0,10),created=fbTime(o?.created_at),updated=fbTime(o?.updated_at);
 const mode=sourceAgeMode({created_ms:created,updated_ms:Number.isFinite(updated)?updated:created},now,cfg.allowOngoing===true,start);
 if(!mode||mode==="ongoing"&&(!Number.isFinite(updated)||!candidate.sourceRevision))return null;
 if(!o||o.id!==candidate.offerId||o.campaign_id!==candidate.campaignId||o.status!=="live"||o.offer_type!==candidate.kind||!fbExactDay(o.start_date)||!fbExactDay(o.end_date)||o.start_date>day||o.end_date<day||!Number.isFinite(created))return null;
 if(o.created_at!==candidate.createdAt||!fbClean(o.title,220)||fbPriceConflict(o))return null;
 if(candidate.sourceRevision&&(!Number.isFinite(candidate.sourceRevision.updatedMs)||fbTime(o.updated_at)!==candidate.sourceRevision.updatedMs||o.start_date!==candidate.sourceRevision.validFrom||o.end_date!==candidate.sourceRevision.validUntil))return null;
 if(o.offer_type==="coupon"&&(typeof o.coupon_code!=="string"||!/^[A-Za-z0-9_-]{1,40}$/.test(o.coupon_code)))return null;
 if(o.offer_type==="deal"&&o.coupon_code)return null;
 const merchant=fbMerchantFromTracking(o.tracking_url,cfg);
 if(!merchant||merchant!==fbMerchantURL(candidate.merchantUrl,cfg))return null;
 return {merchant,mode,title:fbClean(o.title,220),end:o.end_date,code:o.offer_type==="coupon"?o.coupon_code:"",official:o};
}
function fbPriceConflict(o){
 // A clearly contradictory supplied headline is not safe to repeat, even without an added amount.
 const pct=typeof o.percent_off==="number"&&Number.isFinite(o.percent_off)&&o.percent_off>0&&o.percent_off<100;
 const num=x=>typeof x==="number"&&Number.isFinite(x)&&x>0;
 const mentions=[...o.title.matchAll(/(?:^|[^\d.])(\d{1,2}(?:\.\d{1,2})?)\s*%\s*(?:off|discount)\b/gi)].map(x=>Number(x[1]));
 if(pct&&mentions.length===1&&Math.abs(mentions[0]-o.percent_off)>1)return true;
 const rupees=[...o.title.matchAll(/₹\s*([\d,]+(?:\.\d{1,2})?)(?!\d)/g)].map(x=>Number(x[1].replaceAll(",","")));
 if(o.offer_type==="deal"&&num(o.discount_price)&&rupees.length===1&&!/\b(?:from|starting|under|over|above|save|worth|orders?|off|up\s*to|upto|minimum|spend|cashback|mrp)\b/i.test(o.title)&&Math.abs(rupees[0]-o.discount_price)>0.01)return true;
 if(pct&&mentions.length&&num(o.original_price)&&num(o.discount_price)){
  if(o.discount_price>=o.original_price||Math.abs((o.original_price-o.discount_price)/o.original_price*100-o.percent_off)>1)return true;
 }
 return false;
}
function fbOfferPrice(o,c){
 // The official API supplies numerical offer fields but not a product price currency.
 // Use INR only for an explicitly India-only campaign; omit ambiguous basket/threshold prices.
 const text=[o.title,o.description,o.terms].filter(x=>typeof x==="string").join(" ");
 const qualifiers=/\b(?:save|savings|cashback|worth|minimum|min\.?|orders?|spend|purchase|above|over|up\s*to|upto|from|starting|under|off|flat|selected|sitewide|storewide|bogo|free|buy\s+\d+\s+get)\b/i;
 const item=/\b(?:earbuds?|headphones?|phones?|smartphones?|chargers?|tablets?|laptops?|shoes?|sneakers?|sandals?|shirts?|jeans|jackets?|dresses?|sarees?|kurta?s?|necklaces?|earrings?|bracelets?|rings?|lipstick|shampoo|serum|cream|face wash|perfume|lamps?|curtains?|bedsheets?|cushions?|cookware|bottles?)\b/i;
 const amount=x=>typeof x==="number"&&Number.isFinite(x)&&x>0&&x<=1e7&&/^\d+(?:\.\d{1,2})?$/.test(String(x));
 const pct=x=>typeof x==="number"&&Number.isFinite(x)&&x>0&&x<100&&/^\d{1,2}(?:\.\d{1,2})?$/.test(String(x));
 const geo=resolveOfferMarket(c,officialOfferGeo(o));
 const hasOriginal=amount(o.original_price),hasDiscount=amount(o.discount_price),validPair=hasOriginal&&hasDiscount&&o.original_price>o.discount_price;
 const lines=[];
 if(geo?.currency&&o.offer_type==="deal"&&item.test(o.title)&&!qualifiers.test(text)&&hasDiscount&&(o.original_price==null||validPair))lines.push("Listed offer price: "+(geo.currency==="INR"?"₹":"$")+o.discount_price+" (as supplied; check checkout).");
 // Percent may be promoted with exact source wording only: do not infer percent from a threshold.
 if(pct(o.percent_off)){
  const num=String(o.percent_off).replace(".","\\.");
  const stated=new RegExp("(?:^|[^\\d.])((?:up\\s*to|upto)\\s+)?"+num+"\\s*%\\s*(?:off|discount)(?:\\b|$)","i").exec(text);
  const consistent=!hasOriginal&&!hasDiscount||validPair&&Math.abs((o.original_price-o.discount_price)/o.original_price*100-o.percent_off)<=1;
  if(stated&&consistent&&!/\b(?:cashback|save|savings|minimum|orders?|spend|purchase|freebie|bogo)\b/i.test(text))lines.push("Advertised discount: "+(stated[1]?"up to ":"")+o.percent_off+"% off (terms apply).");
 }
 return lines.join("\\n");
}
function fbWait(headers,now,fallback=FB_HOUR){
 const h=headers?.get("Retry-After"), seconds=h&&/^\d+$/.test(h)?Number(h)*1000:NaN;
 const t=Number.isFinite(seconds)?now+seconds:h?Date.parse(h):NaN;
 return Number.isFinite(t)?Math.max(now+fallback,t):now+fallback;
}
async function fbJSON(fetcher,url,init,now){
 try {
  const r=await fetcher(url,{...init,redirect:"error",signal:AbortSignal.timeout(8000)});
  if(r.status===429)return {ok:false,rate:true,retryAt:fbWait(r.headers,now)};
  if(!r.ok)return {ok:false,status:r.status};
  if(Number(r.headers.get("Content-Length"))>500000)return {ok:false};
  const reader=r.body?.getReader();if(!reader)return {ok:false};
  const decoder=new TextDecoder();let raw="",length=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>500000){await reader.cancel();return {ok:false};}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}
  finally{reader.releaseLock();}
  const j=JSON.parse(raw);
  return j&&typeof j==="object"&&!j.error?{ok:true,json:j}:{ok:false};
 }catch{return {ok:false};}
}
function fbTokenProof(d,cfg,now){
 const scopes=fbList(d?.scopes),needed=["pages_manage_posts","pages_read_engagement"];
 if(!d||d.is_valid!==true||d.type!=="PAGE"||String(d.app_id)!==cfg.appId||!scopes||!needed.every(x=>scopes.includes(x)))return false;
 if(d.profile_id!=null&&String(d.profile_id)!==cfg.graphPageId)return false;
 for(const key of ["expires_at","data_access_expires_at"]){const v=d[key];if(typeof v!=="number"||!Number.isFinite(v)||v<0||v!==0&&v*1000<=now+5*60000)return false;}
 if(Array.isArray(d.granular_scopes))for(const g of d.granular_scopes){if(needed.includes(g?.scope)&&Array.isArray(g.target_ids)&&!g.target_ids.map(String).includes(cfg.graphPageId))return false;}
 return true;
}
// Read-only candidate qualification shared by ranking preflight and final publisher.
// Neither routine below claims a slot or posts; conversion is a separate, exact own-CID check.
function fbConfigAllowed(cfg){
 return !!cfg&&cfg.enabled===true&&cfg.channelId===FB_CUE_CHANNEL_ID&&fbId(cfg.graphPageId)&&fbId(cfg.appId)&&/^v\d{1,2}\.0$/.test(cfg.graphVersion||"")&&cfg.pageMappingVerified===true&&fbSource(cfg.sourceUrl)&&[cfg.cueKey,cfg.pageToken,cfg.appToken].every(x=>typeof x==="string"&&x.length>=16);
}
function fbCandidateAllowed(candidate,cfg,now,start){
 return Number.isFinite(now)&&Number.isFinite(start)&&start>=FB_CUTOFF&&start<=now&&!!candidate&&fbInt(candidate.offerId)&&!FB_ARCHIVED.has(candidate.offerId)&&fbInt(candidate.campaignId)&&["deal","coupon"].includes(candidate.kind)&&!!fbMerchantURL(candidate.merchantUrl,cfg);
}
/** @returns {Promise<any>} */
async function fbCandidateProof(candidate,cfg,cue,now,start,validate){
 const hold=(reason,wait=FB_HOUR)=>({status:"held",reason,retryAt:now+wait});
 const unavailable=(r,reason)=>r.rate?{status:"held",reason:"upstream_rate_limited",retryAt:r.retryAt}:hold(reason);
 // Ownership proof is returned by the official authenticated channel endpoint.
  const ch=await cue("/channels/"+FB_CUE_CHANNEL_ID);
  if(!ch.ok)return unavailable(ch,"owned_channel_unavailable");
  const c=ch.json.data;
  if(c?.id!==FB_CUE_CHANNEL_ID||c.status!=="approved"||!fbSource(c.source_url)||!["facebook","facebook page"].includes(String(c.category||"").toLowerCase()))return hold("owned_channel_not_approved",FB_DAY);
  const offer=await cue("/offers/"+candidate.offerId+"?channel_id="+FB_CUE_CHANNEL_ID);
  if(!offer.ok)return unavailable(offer,"offer_unavailable");
  if(!fbOffer(offer.json.data,candidate,now,start,cfg))return hold("offer_not_current_or_attributed");
  const campaign=await cue("/campaigns/"+candidate.campaignId+"?currency=INR");
  if(!campaign.ok)return unavailable(campaign,"campaign_unavailable");
  return fbQualify(candidate,cfg,now,start,validate,offer.json.data,campaign.json.data);
}
async function fbQualify(candidate,cfg,now,start,validate,official,details){
 const hold=(reason,wait=FB_HOUR)=>({status:"held",reason,retryAt:now+wait});
 const proof=fbOffer(official,candidate,now,start,cfg);if(!proof)return hold("offer_not_current_or_attributed");
 const review=cfg.reviewedCampaigns?.[String(candidate.campaignId)];
 const geo=resolveOfferMarket(details,officialOfferGeo(proof.official));
 if(!geo||details?.id!==candidate.campaignId||!fbReviewAllowed(details,proof.merchant,candidate.kind,review,now,cfg))return hold("campaign_or_terms_not_approved",FB_DAY);
 const commission=await reviewedPositiveCommission({campaign:details,offer:proof.official,destination:"facebook",reviews:cfg.commissionReviews,now});
 if(!commission)return hold("commission_unverified",FB_DAY);
 if(commission.mode!=="automatic"&&(!review||review.campaignId!==details.id||review.organicFacebook!==true||review.commissionEligible!==true||!Array.isArray(review.formats)||!review.formats.includes(candidate.kind==="coupon"?"coupons":"deals")||!Number.isFinite(review.reviewedAt)||review.reviewedAt>now||review.fingerprint!==await facebookTermsFingerprint(details)))return hold("campaign_or_terms_not_approved",FB_DAY);
 if(typeof validate==="function"&&!await validate(proof.official))return hold("source_classification_unverified");
 return {status:"qualified",proof,details,geo};
}
// Trusted internal loader returns independently authenticated D1 evidence, not a
// fabricated provider HTTP response. Direct mode retains its original checks.
async function fbRelayQualification(candidate,cfg,now,start,validate,load){
 const hold={status:"held",reason:"relay_proof_unavailable",retryAt:now+300000};
 const evidence=await load();
 if(!evidence||!Number.isSafeInteger(evidence.expires_ms)||evidence.expires_ms<=now||evidence.channel_id!==FB_CUE_CHANNEL_ID||evidence.channel?.id!==FB_CUE_CHANNEL_ID||evidence.channel.status!=="approved"||!fbSource(evidence.channel.source_url)||!["facebook","facebook page"].includes(String(evidence.channel.category||"").toLowerCase()))return hold;
 const qualified=await fbQualify(candidate,cfg,now,start,validate,evidence.offer,evidence.campaign);
 if(qualified.status!=="qualified")return qualified;
 const link=evidence.conversion;
 if(link?.affiliated!==true||link.campaign?.id!==candidate.campaignId||fbMerchantURL(link.original_url,cfg)!==qualified.proof.merchant||!fbPinnedTracking(link.tracking_url,qualified.proof.merchant,cfg))return hold;
 return {...qualified,link};
}
/** @returns {Promise<any>} */
async function fbConversion(candidate,cfg,cue,proof,now){
 const converted=await cue("/links/convert",{url:proof.merchant,channel_id:FB_CUE_CHANNEL_ID,shorten:false,referral_url:FB_SOURCE_URL});
 if(!converted.ok)return {status:"held",reason:converted.rate?"upstream_rate_limited":"conversion_unavailable",retryAt:converted.rate?converted.retryAt:now+FB_HOUR};
 const link=converted.json.data;
 if(link?.affiliated!==true||link.campaign?.id!==candidate.campaignId||fbMerchantURL(link.original_url,cfg)!==proof.merchant||!fbPinnedTracking(link.tracking_url,proof.merchant,cfg))return {status:"held",reason:"conversion_not_affiliated",retryAt:now+FB_HOUR};
 return {status:"eligible",link};
}
function fbCustomerValue(official,details,geo){
 // The same explicit price and physical-item gates used in the public copy, plus
 // comparable same-offer pair and no multi-product/variant qualifiers. Never
 // construct a monetary commission estimate from a campaign's bare payout.
 const text=[official.title,official.description,official.terms].filter(x=>typeof x==="string").join(" ");
 if(!geo?.currency||!fbOfferPrice(official,details).startsWith("Listed offer price:")||
    /\b(?:pack of|combo|bundle|set of|assorted|variants?|sizes?|colou?rs?|multiple)\b/i.test(text))return null;
 const price=official.discount_price,original=official.original_price;
 if(![price,original].every(x=>typeof x==="number"&&Number.isFinite(x)&&x>0&&x<=1e7&&/^\d+(?:\.\d{1,2})?$/.test(String(x)))||original<=price)return null;
 if(official.percent_off!=null&&(!Number.isFinite(official.percent_off)||Math.abs((original-price)/original*100-official.percent_off)>1))return null;
 const minor=x=>Number(String(x).split(".")[0])*100+Number((String(x).split(".")[1]||"").padEnd(2,"0"));
 return {verified:true,currency:geo.currency,offer_price_minor:minor(price),original_price_minor:minor(original)};
}
/** Preflight only: trusted validate callback must verify freshly-read physical source.
 * @param {any} candidate
 * @param {any} cfg
 * @param {typeof fetch} [fetcher]
 * @param {number} [now]
 * @param {(official:any)=>Promise<boolean>|boolean} [validate]
 * @returns {Promise<any>}
 */
async function preflightFacebookCandidate(candidate,cfg,fetcher=fetch,now=Date.now(),validate=undefined,loadRelay=undefined){
 if(!fbConfigAllowed(cfg)||typeof validate!=="function")return {status:"held",reason:"configuration_hold"};
 const start=fbTime(cfg.enabledAfter);
 if(!fbCandidateAllowed(candidate,cfg,now,start)||candidate.kind!=="deal")return {status:"held",reason:"source_hold"};
 const cue=async(path,body)=>fbJSON(fetcher,FB_API+path,{method:body?"POST":"GET",headers:{Authorization:"Token "+cfg.cueKey,Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})},now);
 try{
  const checked=typeof loadRelay==="function"?await fbRelayQualification(candidate,cfg,now,start,validate,loadRelay):await fbCandidateProof(candidate,cfg,cue,now,start,validate);
  if(checked.status!=="qualified")return checked;
  const converted=checked.link?{status:"eligible",link:checked.link}:await fbConversion(candidate,cfg,cue,checked.proof,now);
  if(converted.status!=="eligible")return converted;
  // No URLs, link payload, raw source, credentials or payout amounts leave preflight.
  return {status:"eligible",market:checked.geo.market,merchantDigest:await fbHash(fbProductIdentity(checked.proof.merchant)),customerValue:fbCustomerValue(checked.proof.official,checked.details,checked.geo)};
 }catch{return {status:"held",reason:"preflight_failed",retryAt:now+FB_HOUR};}
}

// Store contract: claim atomically holds the entire Facebook lane, reserve atomically inserts
// an independent receipt keyed by offer+merchant digest before POST, finish records outcome
// and cooldown. Never release an abandoned claim automatically. No credential storage.
/**
 * @param {any} candidate
 * @param {any} cfg
 * @param {any} store
 * @param {typeof fetch} [fetcher]
 * @param {number} [now]
 * @param {(official:any)=>Promise<boolean>|boolean} [validate]
 * @returns {Promise<{status:string,reason:string,postId?:string,retryAt?:number}>}
 */
async function runFacebookPublisher(candidate,cfg,store,fetcher=fetch,now=Date.now(),validate=undefined,loadRelay=undefined){
 const held=(reason)=>({status:"held",reason});
 if(!fbConfigAllowed(cfg)||!store||!["claim","reserve","finish"].every(k=>typeof store[k]==="function"))return held("configuration_hold");
 const start=fbTime(cfg.enabledAfter);
 if(!fbCandidateAllowed(candidate,cfg,now,start))return held("source_hold");
 const lane="facebook:"+FB_CUE_CHANNEL_ID+":"+cfg.graphPageId, key=String(candidate.offerId);
 let claim;
 try{claim=await store.claim({lane,key,now});}catch{return held("receipt_unavailable");}
 if(typeof claim!=="string"||!claim)return held("lane_busy_or_duplicate");
 let reserved=false,posting=false;
 const finish=async (status,reason,retryAt,postId=null)=>{
  try{const done=await store.finish({lane,key,claim,status,reason,retryAt,postId});if(done!==true)return {status:"uncertain",reason:"receipt_completion_failed"};}
  catch{return {status:"uncertain",reason:"receipt_completion_failed"};}
  return {status,reason,...(postId?{postId}:{}),...(retryAt?{retryAt}:{})};
 };
 const blocked=(reason,wait=FB_HOUR)=>finish("held",reason,now+wait);
 const cue=async(path,body)=>fbJSON(fetcher,FB_API+path,{method:body?"POST":"GET",headers:{Authorization:"Token "+cfg.cueKey,Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})},now);
 const graph=async(path,token,body)=>fbJSON(fetcher,FB_GRAPH+"/"+cfg.graphVersion+path,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json",...(body?{"Content-Type":"application/x-www-form-urlencoded"}:{})},...(body?{body:new URLSearchParams(body).toString()}:{})},now);
 const notOk=(r,reason)=>r.rate?finish("held","upstream_rate_limited",r.retryAt):blocked(reason);
 try{
  const qualified=typeof loadRelay==="function"?await fbRelayQualification(candidate,cfg,now,start,validate,loadRelay):await fbCandidateProof(candidate,cfg,cue,now,start,validate);
  if(qualified.status!=="qualified")return finish("held",qualified.reason,qualified.retryAt);
  const {proof,details,geo}=qualified;
  // Graph identity is never derived by equating a browser profile id with Graph id.
  const debug=await graph("/debug_token?"+new URLSearchParams({input_token:cfg.pageToken}),cfg.appToken);
  if(!debug.ok)return notOk(debug,"meta_token_unavailable");
  if(!fbTokenProof(debug.json.data,cfg,now))return blocked("meta_token_not_verified",FB_DAY);
  const me=await graph("/me?fields=id%2Cname%2Clink",cfg.pageToken);
  if(!me.ok)return notOk(me,"meta_page_unavailable");
  if(String(me.json.id)!==cfg.graphPageId||!fbSource(me.json.link))return blocked("meta_page_mismatch",FB_DAY);
  const refreshed=typeof loadRelay==="function"?await fbRelayQualification(candidate,cfg,Date.now(),start,validate,loadRelay):null;
  if(refreshed&&(refreshed.status!=="qualified"||refreshed.link.tracking_url!==qualified.link.tracking_url))return blocked("relay_proof_changed",300000);
  const converted=refreshed?{status:"eligible",link:refreshed.link}:await fbConversion(candidate,cfg,cue,proof,now);
  if(converted.status!=="eligible")return finish("held",converted.reason,converted.retryAt);
  const link=converted.link;
  // Do not reuse older offer URLs, direct merchant links, or affiliate links from another lane.
  const digest=await fbHash(fbProductIdentity(proof.merchant));
  reserved=await store.reserve({lane,key,claim,merchantDigest:digest,now})===true;
  if(!reserved)return finish("held","duplicate_or_receipt_unavailable",now+FB_HOUR);
  const message=[proof.title,"Market: "+geo.region,proof.mode==="ongoing"?"Ongoing retailer offer (checked today).":"",fbOfferPrice(proof.official,details),proof.code?"Coupon: "+proof.code:"","Offer end date: "+proof.end+" (time not supplied). Check current price, stock and terms with the retailer.","Affiliate link: we may earn a commission from eligible purchases."].filter(Boolean).join("\n\n");
  posting=true;
  const post=await graph("/"+cfg.graphPageId+"/feed",cfg.pageToken,{message,link:link.tracking_url,published:"true"});
  const postId=post.json?.id;
  // Never repeat an attempted POST automatically, including a 429 or ambiguous response.
  if(!post.ok||typeof postId!=="string"||!new RegExp("^"+cfg.graphPageId+"_[1-9]\\d{4,30}$").test(postId))return finish("uncertain",post.rate?"meta_rate_limited_after_attempt":"meta_send_unconfirmed",Math.max(now+FB_DAY,post.retryAt||0));
  return finish("published","meta_post_id_returned",now+FB_HOUR,postId);
 }catch{return finish(posting||reserved?"uncertain":"held",posting||reserved?"attempt_not_confirmed":"preflight_failed",now+(posting||reserved?FB_DAY:FB_HOUR));}
}

return {FB_CUE_CHANNEL_ID,FB_SOURCE_URL,facebookTermsFingerprint,preflightFacebookCandidate,runFacebookPublisher};
})();
const facebookReceipts=(()=>{
// Dedicated D1 adapter. No I/O at import; apply schema separately, never auto-reset claims.
const IST_OFFSET_MS=19800000, DAY_MS=86400000, MAX_DAILY_ATTEMPTS=3;
const istDayStart=now=>Math.floor((now+IST_OFFSET_MS)/DAY_MS)*DAY_MS-IST_OFFSET_MS;
function facebookSlot(now){if(!Number.isSafeInteger(now)||now<0)return null;const d=new Date(now+IST_OFFSET_MS),h=d.getUTCHours();return [10,12,19].includes(h)&&d.getUTCMinutes()<5?Math.floor((now+IST_OFFSET_MS)/3600000)*3600000-IST_OFFSET_MS:null;}
// Clock is sampled immediately before durable reservation, not at preflight start.
function createFacebookReceiptStore(db,clock=Date.now,relay=null){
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

return {createFacebookReceiptStore,facebookSlot};
})();
// END GENERATED SHARED SOURCE
const MAX_SAVED_DEALS=100;
// Owner-archived 2027-01-01; never re-expose these IDs after reconciliation.
const ARCHIVED_OFFER_IDS=new Set(["cue-990001","cue-990002","cue-990003","cue-990004","cue-990005","cue-990006","cue-990007","cue-990008","cue-990009","cue-990010","cue-990011","cue-990012","cue-990013","cue-990014"]);
const PUBLIC_SOURCE_CUTOFF=Date.parse("2027-01-01T00:00:00Z");
function officialPublicOffer(raw,now=Date.now()){
 const id=String(raw.id||"");
 if(!/^cue-[1-9]\d*$/.test(id)||ARCHIVED_OFFER_IDS.has(id))return false;
 const created=raw.source_offer_created_at??raw.created_at,start=raw.source_offer_start_date??raw.start_date,end=raw.end_date,today=new Date(now).toISOString().slice(0,10);
 if(!exactDate(start)||!exactDate(end)||start>today||end<today||typeof created!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(created))return false;
 const t=Date.parse(created);
 if(!Number.isFinite(t)||t>now)return false;
 if(t<PUBLIC_SOURCE_CUTOFF||raw.source_offer_verified_mode==="ongoing"){
   const checked=Date.parse(raw.source_offer_checked_at),updated=Date.parse(raw.source_offer_updated_at);
   if(raw.source_offer_verified_mode!=="ongoing"||raw.source_market_verified!==true||!Number.isFinite(checked)||checked>now||checked<now-7*86400000||!Number.isFinite(updated)||updated>checked||updated<t)return false;
 }
 return !raw.coupon_code||!!couponCode(raw.coupon_code);
}
const API="https://developers.cuelinks.com/pub_api/v3";
const CATS=["Beauty & Cosmetics","Jewelry","Electronics & Devices","Home Decor","Outfits & Fashion","Shoes & Footwear","Other Deals","Sales"];
const STORES=["amazon.in","flipkart.com","myntra.com","ajio.com","meesho.com","nykaa.com","tatacliq.com","croma.com","reliancedigital.in","bigbasket.com","jiomart.com","snapdeal.com","firstcry.com","mamaearth.in","sugarcosmetics.com","earthrhythm.com","mycosiq.com","boat-lifestyle.com","gonoise.com","lenskart.com","freecultr.com","chumbak.com","mydesignation.com","beardo.in","jockey.in","thesirona.com","sirona.co.in"];
const DIGITAL=/\b(?:subscription|saas|online course|web hosting|pdf guide|ebook|crypto|credit card|personal loan|insurance|ai tool|ai credits|antivirus|monthly plan|annual plan)\b/i;
const headers={"X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Frame-Options":"DENY","Permissions-Policy":"camera=(), microphone=(), geolocation=()","Cache-Control":"no-store"};
const publicHeaders={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"GET, HEAD, OPTIONS","Access-Control-Allow-Headers":"Content-Type"};
const esc=(x="")=>String(x).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const clean=(x="",n=280)=>typeof x==="string"?x.replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim().slice(0,n):"";
const norm=x=>String(x||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const safeJson=x=>JSON.stringify(x).replace(/[<>&\u2028\u2029]/g,c=>"\\u"+c.charCodeAt(0).toString(16).padStart(4,"0"));
const encoder=new TextEncoder();
const timingEq=(a,b)=>{a=encoder.encode(a);b=encoder.encode(b);let d=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)d|=(a[i]||0)^(b[i]||0);return d===0;};
function safeUrl(raw){
 if(typeof raw!=="string"||raw.length>3000||/[\x00-\x20\x7f\\]/.test(raw))return null;
 try{const u=new URL(raw);if(u.protocol!=="https:"||u.username||u.password||u.port||!u.hostname.includes(".")||u.hostname.startsWith("[")||/^[\d.]+$/.test(u.hostname)||/\.(?:local|internal|localhost|test|invalid|example|onion|home|lan)$/.test(u.hostname)||u.hostname.endsWith("."))return null;return u;}catch{return null;}
}
function hostIs(h,d){return h===d||h.endsWith("."+d);}
function trackingUrl(raw){const u=safeUrl(raw);return u&&(hostIs(u.hostname,"clnk.in")||hostIs(u.hostname,"linksredirect.com"))?raw:null;}
function officialMerchantUrl(raw){const u=safeUrl(raw);return !u||trackingUrl(raw)||hostIs(u.hostname,"cuelinks.com")?null:u.href;}
function merchantUrl(raw,env={}){
 const u=safeUrl(raw);if(!u||trackingUrl(raw)||hostIs(u.hostname,"cuelinks.com"))return null;
 const extra=String(env.MERCHANT_HOSTS||"").split(",").map(s=>s.trim().toLowerCase()).filter(s=>/^[a-z0-9.-]+\.[a-z]{2,}$/.test(s));
 return [...STORES,...extra].some(d=>hostIs(u.hostname,d))?u.href:null;
}
function offerMerchant(link,env){if(!trackingUrl(link))return merchantUrl(link,env);const u=new URL(link);return u.searchParams.getAll("url").length===1?merchantUrl(u.searchParams.get("url"),env):null;}
function imageUrl(raw){const u=safeUrl(raw);if(!u||trackingUrl(raw)||/\.svg(?:[?#]|$)|(?:placeholder|favicon|\/logo\/|logo_|_logo|cuelinks-og)/i.test(raw))return "";return u.href;}
function siteUrl(env,request){const u=safeUrl(env.PUBLIC_SITE_URL||"");if(u&&u.pathname==="/"&&!u.search&&!u.hash)return u.origin;return request?new URL(request.url).origin:"";}
function detectCategory(d){
 const t=clean(d.title,250).toLowerCase(), desc=clean(d.description,500).toLowerCase();
 if(/\b(?:gift|freebie|voucher|coupon)\b/.test(t)&&/\b(?:order|purchase|spend|above|over|worth|minimum)\b/.test(t+" "+desc))return "";
 if(DIGITAL.test(t+" "+desc))return "";
 if(/\b(?:jockey|briefs?|boxers?|underwear|lingerie|socks?|shawls?|scarves?|stoles?|sarees?|kurt[ai]s?|dress(?:es)?|t-?shirts?|shirt|jeans|joggers?|trousers?|hoodies?|jackets?|clothing|apparel|satchels?|handbags?|purses?|crossbody|tote|backpacks?)\b/.test(t))return "Outfits & Fashion";
 if(/\b(?:sirona|tampons?|menstrual cups?|sanitary pads?|period panties|intimate wash|skincare|skin care|moisturis\w*|cream|serum|face wash|cosmetics?|lipstick|makeup|shampoo|perfume|grooming|beauty)\b/.test(t))return "Beauty & Cosmetics";
 if(/\b(?:necklaces?|earrings?|bangles?|bracelets?|pendants?|anklets?|mangalsutra|jewel\w*|rings?|chains?)\b/.test(t))return "Jewelry";
 if(/\b(?:shoes?|sneakers?|sandals?|slippers?|footwear|boots?|heels?|loafers?|flip flops?|crocs)\b/.test(t))return "Shoes & Footwear";
 if(/\b(?:earbuds?|headphones?|phones?|mobiles?|iphone|smartphones?|smartwatches?|speakers?|chargers?|power banks?|tablets?|tv|televisions?|cameras?|electronics?|gadgets?|laptops?|computers?|keyboards?|mouse|monitors?|ssds?|processors?|printers?)\b/.test(t))return "Electronics & Devices";
 if(/\b(?:decor|lamps?|curtains?|bedsheets?|cushions?|vases?|furniture|mugs?|wall art|kitchen|cookware|bottles?)\b/.test(t))return "Home Decor";
 return "";
}
// Classify the offer itself, not the merchant name or an advertised discount amount.
function offerKind(d){
 if(d.source_offer_kind==="sale"&&d.source_offer_category==="Sales"&&d.offer_type==="deal"&&!d.coupon_code)return "sale";
 if(d.source_offer_kind==="product"&&CATS.includes(d.source_offer_category)&&d.source_offer_category!=="Sales"&&d.offer_type==="deal"&&!d.coupon_code)return "product";
 if(d.source_offer_kind==="coupon"&&d.source_offer_category==="Coupons"&&d.offer_type==="coupon"&&couponCode(d.coupon_code))return "coupon";
 const t=clean(d.title,250),desc=clean(d.description,500),terms=clean(d.terms,600),type=norm(d.offer_type);
 if(DIGITAL.test(t+" "+desc))return "unknown";
 if(type==="coupon"||type==="voucher"||couponCode(d.coupon_code)||/\b(?:coupon(?: code)?|promo(?:tional)? code|discount code|voucher|gift card|cashback)\b/i.test(t)||/\b(?:use|apply|enter|redeem)\s+(?:the\s+)?(?:coupon|promo|discount|voucher)\s*(?:code)?\b/i.test(t+" "+desc+" "+terms)||/\b(?:free gift|freebie|complimentary gift)\b/i.test(t)&&/\b(?:order|purchase|spend|above|over|minimum|worth)\b/i.test(t+" "+desc+" "+terms))return "coupon";
 // Multi-buy offers and basket/storewide promotions are not individual product listings.
 const multiBuy=/\b(?:bogo|b\d+g\d+|buy\s+one\s+get\s+one)\b|\b(?:buy|get|pick|purchase|shop)\s+(?:any\s+)?(?:\d+|one|two|three|four)\b.{0,70}\bget\s+(?:\d+|one|two|three|four)\b.{0,40}\bfree\b|\b\d+\s*\+\s*\d+\s+free\b/i;
 const wholeOrder=/\b(?:site[ -]?wide|store[ -]?wide|whole[ -]store|all[ -]store|everything|entire[ -](?:site|store|range|collection)|all orders|first order|new customers?|across (?:the )?(?:site|store|range|collection)|(?:on|for|with) (?:any |every |your |qualifying )?(?:order|purchase|cart|basket)s?\b)\b/i;
 const genericCategory=/\b(?:off|discount|sale)\s*(?:on|across|for|:|\|)?\s*(?:all |any |select(?:ed)? |entire |women(?:'s)? |men(?:'s)? )?(?:clothing|apparel|fashion|beauty|cosmetics|skincare|footwear|shoes|jewellery|jewelry|electronics|accessories|gadgets|products|items|collection|range|styles)(?:\s*(?:[!|.]|$))/i;
 if(wholeOrder.test(t)||genericCategory.test(t)||multiBuy.test(t)&&/\b(?:any|all|select(?:ed)?|entire range|collection)\b/i.test(t))return "coupon";
 // Category keywords alone (e.g. a store brand, 'beauty', 'fashion', 'electronics')
 // do not establish an identifiable physical item. Do not infer one from a savings amount.
 const item=/\b(?:briefs?|boxers?|underwear|lingerie|socks?|shawls?|scarves?|stoles?|sarees?|kurt[ai]s?|dress(?:es)?|t-?shirts?|shirts?|jeans|joggers?|trousers?|hoodies?|jackets?|satchels?|handbags?|purses?|crossbody|tote|backpacks?|tampons?|menstrual cups?|sanitary pads?|period panties|intimate wash|moisturis\w*|cream|serum|face wash|lipstick|makeup|shampoo|perfume|necklaces?|earrings?|bangles?|bracelets?|pendants?|anklets?|mangalsutra|rings?|chains?|shoes?|sneakers?|sandals?|slippers?|boots?|heels?|loafers?|flip flops?|crocs|earbuds?|headphones?|phones?|mobiles?|iphone|smartphones?|smartwatches?|speakers?|chargers?|power banks?|tablets?|tv|televisions?|cameras?|laptops?|computers?|keyboards?|mouse|monitors?|ssds?|processors?|printers?|lamps?|curtains?|bedsheets?|cushions?|vases?|furniture|mugs?|wall art|cookware|bottles?)\b/i;
 if(detectCategory(d)&&item.test(t))return "product";
 return multiBuy.test(t)?"coupon":"unknown";
}
function couponCode(raw){return typeof raw==="string"&&/^[A-Za-z0-9](?:[A-Za-z0-9_.+% -]{0,78}[A-Za-z0-9_.+%-])?$/.test(raw)?raw:"";}
function priceFields(d){
 const t=clean(d.title,250)+" "+clean(d.description,600)+" "+clean(d.terms,600);
 // Never interpret thresholds, cashback, value savings, or starting prices as actual prices.
 const qualified=/\b(?:save|savings|cashback|worth|minimum|min\.?|orders?|spend|purchase|above|over|up to|upto|from|starting|under|off|flat)\b/i;
 let amount="";
 if((!d.source_market_verified||["INR","USD"].includes(d.currency))&&!qualified.test(t)&&!/\b(?:bogo|b\d+g\d+|buy\s+(?:\d+|one|two|three)\b.{0,70}\bget\s+(?:\d+|one|two|three)\b|free|save)\b/i.test(t)&&d.discount_price!=null&&/^\d+(?:\.\d{1,2})?$/.test(String(d.discount_price))&&Number(d.discount_price)>0)amount=(d.currency==="USD"?"$":"₹")+String(d.discount_price);
 const p=String(d.percent_off??"");let discount=/^\d{1,2}(?:\.\d+)?$/.test(p)&&Number(p)>0&&Number(p)<100?(qualified.test(t)?"Up to ":"")+p+"% off":"";
 return {price:amount,discount};
}
function isLive(d,today=new Date().toISOString().slice(0,10)){
 return d.status==="live"&&(!d.start_date||String(d.start_date).slice(0,10)<=today)&&(!d.end_date||String(d.end_date).slice(0,10)>=today);
}
function listHas(x,pattern){return Array.isArray(x)&&x.some(v=>typeof v==="string"&&pattern.test(v));}
// Explicit campaign-level terms take priority over broader media flags.
// Conservative policy dated 2026-12-30; review before changing allow/deny.
function restrictedMerchant(raw,c={},store=""){
 const host=safeUrl(raw)?.hostname||"",domain=String(c.domain||"").toLowerCase().replace(/^https?:\/\//,"").split("/")[0];
 const names=norm([c.name,c.campaign_name,store].filter(Boolean).join(" "));
 for(const name of ["amazon","flipkart","myntra","ajio","meesho"]){
  const domains=name==="amazon"?["amazon.in","amazon.com","amazon.co.uk","amazon.ca","amazon.de","amazon.ae","amazon.sg","amazon.com.au","amazon.fr","amazon.it","amazon.es","amazon.co.jp","amazon.com.br","amazon.com.mx"]: [name+".com",name+".in"];
  if(domains.some(d=>hostIs(host,d)||hostIs(domain,d))||new RegExp("\\b"+name+"\\b").test(names))return name;
 }
 return "";
}
function merchantPolicy(raw,channel,automatic=false,c={},store=""){
 const merchant=restrictedMerchant(raw,c,store);
 if(channel==="telegram"&&["myntra","ajio","meesho"].includes(merchant))return false;
 // AJIO's terms forbid API traffic; the Worker is API-only, so do not
 // assume automatic or manual API-based promotion is permitted.
 if(merchant==="ajio")return false;
 // Meesho forbids deep links; never substitute its homepage for a product.
 if(merchant==="meesho"){
  const u=safeUrl(raw);
  if(automatic||!u||u.pathname!=="/"||u.search||u.hash)return false;
 }
 return true;
}
function noPayableCategory(c,category=""){
 const all=(Array.isArray(c?.payout_categories)?c.payout_categories:[]).filter(x=>x&&x.is_header!==true);
 const matching=all.filter(x=>category&&norm(x.name)===norm(category));
 const selected=matching.length?matching:all;
 // Only act on clear nonpayable evidence, not on missing/unknown rates.
 const nonpayable=x=>/^(?:0+(?:\.0+)?(?:\s*%)?|not payable|non payable|no commission|excluded)$/i.test(String(x.payout??"").trim())||/\b(?:non affiliate|not payable|excluded)\b/i.test(String(x.name||""));
 return selected.length>0&&selected.every(nonpayable);
}
function permits(c,channel,merchant="",automatic=false,store="",category=""){
 if(!c||!["open","approved"].includes(c.access_status)||!merchantPolicy(merchant,channel,automatic,c,store)||noPayableCategory(c,category))return false;
 if(restrictedMerchant(merchant,c,store)&&c.access_status!=="approved")return false;
 const web=/^(?:web|mobile web|desktop web)$/i;
 // Explicit social media is permitted by Cuelinks for Telegram, subject to publisher flag and exclusions.
 if(channel==="telegram"&&c.social_media_publishers_allowed!==true)return false;
 const medium=channel==="telegram"?/^(?:telegram|social media)$/i:/^(?:deals|coupon(?:s)?|content(?: sites?)?|website|blogs?)$/i;
 const forbidden=channel==="telegram"?/^(?:telegram|social media|social networking|api traffic|all)$/i:/^(?:deals|coupons?|content(?: sites?)?|website|blogs?|api traffic|all)$/i;
 return listHas(c.platforms?.allowed,web)&&!listHas(c.platforms?.disallowed,web)&&listHas(c.media?.allowed,medium)&&!listHas(c.media?.disallowed,forbidden);
}
async function api(env,path,opts={},budget=null){
 if(!env.CUELINKS_API_KEY||budget?.rateLimited||budget?.authDenied)return null;
 try{const r=await fetch(API+path,{...opts,redirect:"error",signal:AbortSignal.timeout(5000),headers:{Authorization:"Token "+env.CUELINKS_API_KEY,...opts.headers}});if(r.status===429&&budget){budget.rateLimited=true;budget.providerRateLimited=true;if(budget.providerState)budget.providerState.paused=true;}if((r.status===401||r.status===403)&&budget){budget.authDenied=true;if(budget.providerState)budget.providerState.paused=true;}if(!r.ok)return null;return (await r.json()).data??null;}catch{return null;}
}
async function campaign(env,id,cache,budget=null){
 if(!Number.isSafeInteger(Number(id))||Number(id)<=0)return null;
 const key=String(id);if(!cache.has(key))cache.set(key,await api(env,"/campaigns/"+encodeURIComponent(key)+"?currency=INR",{},budget));return cache.get(key);
}
async function convert(env,raw,channel,cache,expectedId,owned,automatic=false,store="",category="",budget=null){
 const officialCampaign=cache.get(String(expectedId)),official=!!officialCampaign&&sharedEnabled(env)&&sharedSource.campaignDomainMatches(officialCampaign,raw);
 const url=official?officialMerchantUrl(raw):merchantUrl(raw,env);if(!url||!owned?.id||!owned.site||!merchantPolicy(url,channel,automatic,officialCampaign||{},store))return null;
 // An explicit approved channel is mandatory. Unshortened tracking is needed to prove cid.
 const body={url,shorten:false,subid:channel,channel_id:Number(owned.id),referral_url:owned.site};
 const d=await api(env,"/links/convert",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)},budget);
 if(!d||d.affiliated!==true||!channelPinnedTracking(d.tracking_url,owned.id)||(official?officialMerchantUrl(d.original_url):merchantUrl(d.original_url,env))!==url||!d.campaign?.id||(expectedId&&String(expectedId)!==String(d.campaign.id)))return null;
 // Posting copy may have only the exact proven destination in its CTA.
 if(!telegramTrackingTarget(d.tracking_url,url,env,official))return null;
 const c=await campaign(env,d.campaign.id,cache,budget);
 if(!permits(c,channel,url,automatic,store,category))return null;
 return {url:d.tracking_url,campaign_id:String(d.campaign.id),campaign_access:c.access_status,proof:{affiliated:d.affiliated,original_url:d.original_url,tracking_url:d.tracking_url,campaign:{id:d.campaign.id}}};
}
async function kvList(env,key){if(!env.DEALS_KV)throw Error("KV unavailable");const x=await env.DEALS_KV.get(key);if(x==null)return [];const arr=JSON.parse(x);if(!Array.isArray(arr))throw Error("Invalid KV list");return arr;}
function publicDeal(d,env={},gate=null){
 if(!d||typeof d!=="object"||Array.isArray(d))return null;
 const verified=rawEvidenceCurrent(d,env,Date.now(),gate)&&(!sharedEnabled(env)||d.source_market_verified===true&&((d.market==="IN"&&d.region==="India")||(d.market==="US"&&d.region==="USA"))),publicVerified=verified&&officialPublicOffer(d)&&typeof d.source_offer_created_at==="string"&&typeof d.source_offer_start_date==="string";
 const kind=offerKind(d);
 if(kind==="unknown")return null;
 const category=kind==="coupon"?"Coupons":kind==="sale"?"Sales":d.source_offer_category||detectCategory(d);
 if(!category)return null;
 const f=priceFields(d);
 // Legacy data may have extracted prices without qualifiers; never trust them.
 const market=d.source_market_verified&&((d.market==="IN"&&d.region==="India")||(d.market==="US"&&d.region==="USA"))?d.market:"",currency=market&&d.currency===(market==="IN"?"INR":"USD")?d.currency:"";
 const price=kind==="product"&&d.price_source==="cuelinks_discount_price"&&typeof d.price==="string"&&/^[₹$]\d+(?:\.\d{1,2})?$/.test(d.price)&&f.price===d.price&&(!d.source_market_verified||currency)?d.price:"";
 return {id:clean(d.id,120),title:clean(d.title,250),store:clean(d.store,100),category,offer_kind:kind,coupon_code:kind==="coupon"?couponCode(d.coupon_code):"",region:market?d.region:"",market,currency,price_source:price?"cuelinks_discount_price":"",...(price&&currency&&Number.isFinite(d.discount_price)&&d.discount_price>0?{discount_price:d.discount_price,...(Number.isFinite(d.original_price)&&d.original_price>d.discount_price&&/^\d+(?:\.\d{1,2})?$/.test(String(d.original_price))?{original_price:d.original_price}:{})}:{}),image_url:imageUrl(d.image_url),description:clean(d.description,500),price,discount:f.discount,added_at:/^\d{4}-\d{2}-\d{2}$/.test(d.added_at||"")?d.added_at:"",url:verified?d.url:"",affiliate_verified:verified,end_date:/^\d{4}-\d{2}-\d{2}$/.test(d.end_date||"")?d.end_date:"",link_status:verified?"verified_cuelinks":"unverified",public_offer_verified:publicVerified,source_offer_created_at:publicVerified?d.source_offer_created_at:"",source_offer_start_date:publicVerified?d.source_offer_start_date:"",offer_freshness:publicVerified?(Date.now()-Date.parse(d.source_offer_created_at)<=86400000?"live":"ongoing"):""};
}
const RECONCILE_KEY="legacy_affiliate_reconciliation_v1";
const RECONCILE_TTL_MS=7*86400000;
const RECONCILE_SCHEDULE_KEY="legacy_affiliate_schedule_v1";
const CHANNEL_GATE_KEY="affiliate_website_channel_gate_v1";
const RECONCILE_RENEW_MS=6*86400000;
function canonicalSite(env){const u=safeUrl(env.PUBLIC_SITE_URL||"");return u&&u.pathname==="/"&&!u.search&&!u.hash?u.origin:"";}
function configuredChannel(env){return channelNumber(env.CUELINKS_WEBSITE_CHANNEL_ID);}
function channelNumber(value){const raw=String(value||"");return /^\d+$/.test(raw)&&Number.isSafeInteger(Number(raw))&&Number(raw)>0?String(Number(raw)):"";}
async function recordKey(d){const bytes=await crypto.subtle.digest("SHA-256",encoder.encode(JSON.stringify(d)));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");}
async function reconciliationMap(env,strict=false){
 const raw=await env.DEALS_KV.get(RECONCILE_KEY);if(raw==null)return {};
 try{const v=JSON.parse(raw);if(v&&typeof v==="object"&&!Array.isArray(v))return v;}catch{}
 if(strict)throw Error("Invalid reconciliation map");return {};
}
function channelPinnedTracking(raw,channel){
 if(!trackingUrl(raw))return null;
 const u=new URL(raw),ids=u.searchParams.getAll("cid");
 return ids.length===1&&ids[0]===channel?raw:null;
}
function overlayCurrent(v,env,now=Date.now(),gate=null){
 const channel=configuredChannel(env),site=canonicalSite(env);
 if(!channel||!site||!v||v.channel_id!==channel||v.site!==site||!channelPinnedTracking(v.url,channel))return false;
 const t=Date.parse(v.checked_at);
 return Number.isFinite(t)&&t<=now&&now-t<=RECONCILE_TTL_MS&&proofAfterGate(t,gate,env)&&(!v.end_date||/^\d{4}-\d{2}-\d{2}$/.test(v.end_date)&&v.end_date>=new Date(now).toISOString().slice(0,10));
}
// A boolean alone is never proof: pin raw URL to the currently configured
// publisher channel + canonical website and require fresh successful validation.
function rawEvidenceCurrent(d,env,now=Date.now(),gate=null){
 if(d?.source_relay_expires_ms!=null&&(env.DLO_SAFE_ROLLBACK==="1"||!Number.isSafeInteger(d.source_relay_expires_ms)||d.source_relay_expires_ms<=now||env.ENABLE_DLO_RELAY_CONSUMERS!=="1"||env.ENABLE_DLO_SOURCE_RELAY!=="1"||env.ENABLE_DLO_RELAY_WEBSITE_PROOFS!=="1"))return false;
 if(!d||!commissionPolicy.commissionProofCurrent(d.commission_proof,commissionPolicy.commissionReviews(env.DLO_COMMISSION_REVIEWS_JSON),"website",String(d.id||"").replace(/^cue-/,""),d.campaign_id,now)||d.affiliate_verified!==true||!merchantPolicy(d.merchant_url||offerMerchant(d.url,env),"website",!String(d.id||"").startsWith("manual-"),{},d.store))return false;
 if(restrictedMerchant(d.merchant_url||offerMerchant(d.url,env),{},d.store)&&d.affiliate_campaign_access!=="approved")return false;
 if(typeof d.source_offer_created_at==="string"&&!telegramTrackingTarget(d.url,officialMerchantUrl(d.merchant_url),env,true))return false;
 return overlayCurrent({url:d.url,channel_id:d.affiliate_channel_id,site:d.affiliate_site,checked_at:d.affiliate_checked_at,end_date:d.end_date},env,now,gate);
}
async function readChannelGate(env){
 if(!env.DEALS_KV)return null;
 const raw=await env.DEALS_KV.get(CHANNEL_GATE_KEY);if(raw==null)return null;
 try{
  const gate=JSON.parse(raw);
  if(gate&&typeof gate==="object"&&!Array.isArray(gate)&&typeof gate.channel==="string"&&typeof gate.site==="string"&&typeof gate.blocked==="boolean"&&Number.isFinite(gate.invalid_before))return gate;
 }catch{}
 return {invalid:true};
}
function proofAfterGate(checked,gate,env){
 if(!gate)return true;
 if(gate.invalid)return false;
 if(gate.channel!==configuredChannel(env)||gate.site!==canonicalSite(env))return checked>gate.invalid_before;
 return !gate.blocked&&checked>gate.invalid_before;
}
async function updateChannelGate(env,id,site,approved){
 if(!env.DEALS_KV)return;
 const previous=await readChannelGate(env),matching=previous&&!previous.invalid&&previous.channel===id&&previous.site===site;
 if(approved){
  if(previous?.invalid||matching&&previous.blocked){
   await env.DEALS_KV.put(CHANNEL_GATE_KEY,JSON.stringify({channel:id,site,blocked:false,invalid_before:matching?previous.invalid_before:Date.now()}));
  }
  return;
 }
 if(matching&&previous.blocked)return;
 // No active evidence means nothing is being exposed. Avoid unnecessary KV writes.
 const now=Date.now(),raw=await kvList(env,"deals_list"),overlays=await reconciliationMap(env);
 if(!raw.some(d=>rawEvidenceCurrent(d,env,now,previous))&&!Object.values(overlays).some(v=>overlayCurrent(v,env,now,previous)))return;
 await env.DEALS_KV.put(CHANNEL_GATE_KEY,JSON.stringify({channel:id,site,blocked:true,invalid_before:now}));
}
async function effectiveRecords(env){
 const raw=await kvList(env,"deals_list"),overlays=await reconciliationMap(env),gate=await readChannelGate(env),now=Date.now();
 // Relay listings require both the original TTL and a still-current D1
 // revision. One bounded read, not one request per item. Storage failure hides
 // relay listings, never exposes a stale affiliate URL.
 const relayIds=raw.filter(d=>d?.source_relay_expires_ms!=null&&rawEvidenceCurrent(d,env,now,gate)&&/^cue-[1-9]\d*$/.test(d.id)).slice(-MAX_SAVED_DEALS).map(d=>Number(d.id.slice(4))).filter(Number.isSafeInteger);
 let currentRelay=new Map();
 if(relayIds.length&&sharedAvailable(env)){
  try{
   const r=await env.DLO_SHARED_DB.prepare("SELECT p.offer_id,p.checked_ms,p.expires_ms,p.affiliate_url FROM dlo_relay_proofs p JOIN dlo_source_offers s ON s.offer_id=p.offer_id AND s.campaign_id=p.campaign_id AND s.merchant_key=p.merchant_key AND s.updated_ms=p.updated_ms AND s.checked_ms=p.checked_ms WHERE p.destination='website' AND p.offer_id IN ("+relayIds.map(()=>"?").join(",")+") AND p.expires_ms>? AND NOT EXISTS(SELECT 1 FROM dlo_relay_holds h WHERE h.destination=p.destination AND h.offer_id=p.offer_id AND h.campaign_id=p.campaign_id AND h.merchant_key=p.merchant_key AND h.updated_ms=p.updated_ms AND h.checked_ms>=p.checked_ms)").bind(...relayIds,now).all();
   if(r?.success===true&&Array.isArray(r.results)&&r.results.length<=MAX_SAVED_DEALS)currentRelay=new Map(r.results.map(x=>[x.offer_id,x]));
  }catch{}
 }
 return Promise.all(raw.map(async d=>{
  if(!d||typeof d!=="object"||Array.isArray(d))return d;
  if(d.source_relay_expires_ms!=null){
   const proof=currentRelay.get(Number(String(d.id).slice(4)));
   return proof&&proof.checked_ms===Date.parse(d.source_offer_checked_at)&&proof.expires_ms===d.source_relay_expires_ms&&proof.affiliate_url===d.url&&rawEvidenceCurrent(d,env,now,gate)?d:{...d,url:"",affiliate_verified:false};
  }
  const v=overlays[await recordKey(d)];
  if(commissionPolicy.commissionProofCurrent(v?.commission_proof,commissionPolicy.commissionReviews(env.DLO_COMMISSION_REVIEWS_JSON),"website",String(d.id||"").replace(/^cue-/,""),d.campaign_id,now)&&overlayCurrent(v,env,now,gate)&&(!restrictedMerchant(d.merchant_url||offerMerchant(d.url,env),{},d.store)||v.campaign_access==="approved")&&merchantPolicy(d.merchant_url||offerMerchant(d.url,env),"website",!String(d.id||"").startsWith("manual-"),{},d.store))return {...d,url:v.url,affiliate_verified:true,end_date:v.end_date||d.end_date,affiliate_checked_at:v.checked_at,affiliate_channel_id:v.channel_id,affiliate_site:v.site,affiliate_campaign_access:v.campaign_access,commission_proof:v.commission_proof};
  if(rawEvidenceCurrent(d,env,now,gate))return d;
  // Preserve persisted raw record for later reconciliation; only this view is sanitized.
  return {...d,url:"",affiliate_verified:false};
 }));
}
async function publicDeals(env){return (await effectiveRecords(env)).map(d=>publicDeal(d,env)).filter(d=>d?.public_offer_verified===true);}
function productIdentity(raw){
 const u=new URL(raw);u.hash="";
 for(const k of [...u.searchParams.keys()])if(/^(?:utm_(?:source|medium|campaign|content|term)|fbclid|gclid)$/i.test(k))u.searchParams.delete(k);
 u.searchParams.sort();return u.href;
}
async function checkOwnedWebsiteChannel(env,budget=null){
 const id=configuredChannel(env),site=canonicalSite(env);
 if(!id||!site||!env.CUELINKS_API_KEY)return null;
 const c=await api(env,"/channels/"+encodeURIComponent(id),{},budget);
 const source=safeUrl(c?.source_url);
 const approved=!!(c&&String(c.id)===id&&c.status==="approved"&&["website blog","website","blog","deal coupon website","deal and coupon website"].includes(norm(c.category))&&source&&source.origin===site&&source.pathname==="/"&&!source.search&&!source.hash);
 // A known or newly observed unverified approval cuts off active evidence;
 // reapproval never resurrects links checked before the cutoff.
 await updateChannelGate(env,id,site,approved);
 return approved?{id,site,channel:c}:null;
}
function telegramHandle(env){
 const configured=String(env.TELEGRAM_CHANNEL_HANDLE||""),existing=String(env.CHANNEL_ID||"");
 if(configured&&existing.startsWith("@")&&configured.toLowerCase()!==existing.toLowerCase())return "";
 const handle=configured||existing;
 return /^@[A-Za-z][A-Za-z0-9_]{4,31}$/.test(handle)?handle:"";
}
// Read-only official Bot API proof. Returns only fixed diagnostic status,
// never token, API URL, bot/chat identity, or response body.
async function verifyTelegramCredential(env,handle=telegramHandle(env),budget={rateLimited:false}){
 const expected=String(env.TELEGRAM_EXPECTED_CHAT_ID||"");
 if(!env.BOT_TOKEN||!handle||!/^\-100\d{5,15}$/.test(expected))return "configuration_required";
 async function get(method,params={}){
  if(budget.rateLimited)return {status:"rate_limited"};
  try{
   const query=new URLSearchParams(params);
   const r=await fetch("https://api.telegram.org/bot"+env.BOT_TOKEN+"/"+method+(query.size?"?"+query:""),{method:"GET",redirect:"error",signal:AbortSignal.timeout(5000)});
   if(r.status===429){budget.rateLimited=true;return {status:"rate_limited"};}
   if(!r.ok)return {status:"bot_api_unavailable"};
   const data=await r.json();
   if(data?.error_code===429){budget.rateLimited=true;return {status:"rate_limited"};}
   return data?.ok===true&&data.result?{status:"ok",value:data.result}:{status:"bot_api_unavailable"};
  }catch{return {status:"bot_api_unavailable"};}
 }
 const me=await get("getMe");if(me.status!=="ok")return me.status;
 const bot=me.value;if(bot.is_bot!==true||!Number.isSafeInteger(bot.id)||bot.id<=0)return "bot_identity_unverified";
 const chat=await get("getChat",{chat_id:handle});if(chat.status!=="ok")return chat.status;
 if(chat.value.type!=="channel"||String(chat.value.username||"").toLowerCase()!==handle.slice(1).toLowerCase()||String(chat.value.id)!==expected)return "chat_identity_mismatch";
 const member=await get("getChatMember",{chat_id:handle,user_id:String(bot.id)});if(member.status!=="ok")return member.status;
 if(String(member.value.user?.id)!==String(bot.id)||!["administrator","creator"].includes(member.value.status)||member.value.can_post_messages!==true)return "posting_permission_unverified";
 return "verified";
}
async function checkOwnedTelegramChannel(env,budget=null){
 const id=channelNumber(env.CUELINKS_TELEGRAM_CHANNEL_ID),handle=telegramHandle(env);
 if(!id||!/^@[A-Za-z][A-Za-z0-9_]{4,31}$/.test(handle)||!env.CUELINKS_API_KEY)return null;
 const site="https://t.me/"+handle.slice(1).toLowerCase(), c=await api(env,"/channels/"+encodeURIComponent(id),{},budget);
 const source=safeUrl(c?.source_url);
 return c&&String(c.id)===id&&c.status==="approved"&&norm(c.category)==="telegram"&&source&&source.origin==="https://t.me"&&!source.search&&!source.hash&&source.pathname.toLowerCase().replace(/\/$/,"")==="/"+handle.slice(1).toLowerCase()?{id,site,handle,channel:c}:null;
}
async function reconcileRecord(env,d,owned,cache,gate=null){
 return {status:"commission_review_required"};
}
async function reconcileLegacy(env,offset=0,limit=5,expectedKey="",renew=false){
 if(!env.DEALS_KV||!env.CUELINKS_API_KEY||!configuredChannel(env)||!canonicalSite(env))return {ok:false,error:"website_channel_configuration_required"};
 const owned=await checkOwnedWebsiteChannel(env);if(!owned)return {ok:false,error:"website_channel_unverified"};
 return locked(env,async()=>{
  const raw=await kvList(env,"deals_list"),map=await reconciliationMap(env,true),gate=await readChannelGate(env),cache=new Map(),updates=[],results=[];
  for(const d of raw.slice(offset,offset+limit)){
   const key=await recordKey(d),id=clean(d?.id,120)||"invalid";
   if(expectedKey&&key!==expectedKey)return {ok:false,error:"record_changed_retry"};
   if(overlayCurrent(map[key],env,Date.now(),gate)&&(!renew||Date.now()-Date.parse(map[key].checked_at)<RECONCILE_RENEW_MS)){results.push({id,status:"already_reconciled"});continue;}
   const r=await reconcileRecord(env,d,owned,cache,gate);
   const row={id,status:r.status};results.push(row);
   if(r.overlay)updates.push({key,overlay:r.overlay,row});
  }
  if(updates.length){
   // Only the validation overlay is written; never rewrite deals_list or posted_ids.
   // Re-read to retain other reconciliation batches. Offer cron never touches this key.
   const current=await reconciliationMap(env,true),now=Date.now();
   const liveKeys=new Set(await Promise.all((await kvList(env,"deals_list")).map(recordKey)));
   for(const k of Object.keys(current))if(!liveKeys.has(k)||!overlayCurrent(current[k],env,now,gate))delete current[k];
   for(const {key,overlay,row} of updates){if(liveKeys.has(key))current[key]=overlay;else row.status="record_changed_retry";}
   if(updates.some(({key})=>liveKeys.has(key)))await env.DEALS_KV.put(RECONCILE_KEY,JSON.stringify(current));
  }
  return {ok:true,offset,checked:results.length,verified:results.filter(x=>x.status==="verified").length,next_offset:offset+limit<raw.length?offset+limit:null,results};
 });
}
// No HTTP route invokes this scheduler. Explicit configuration is required; admin
// authentication stays unchanged. One legacy record per tick, independent of new offers.
async function scheduledReconciliation(env){
 if(env.ENABLE_LEGACY_RECONCILIATION!=="1")return {ok:true,status:"disabled",checked:0,verified:0};
 const channel=configuredChannel(env),site=canonicalSite(env);
 if(!env.DEALS_KV||!env.CUELINKS_API_KEY||!channel||!site)return {ok:false,status:"configuration_required",checked:0,verified:0};
 const now=Date.now(),rawState=await env.DEALS_KV.get(RECONCILE_SCHEDULE_KEY);
 let state;try{state=rawState?JSON.parse(rawState):null;}catch{state=null;}
 if(!state||state.site!==site||state.channel!==channel||!Number.isFinite(state.started)||!Array.isArray(state.checked)||state.checked.length>500||!state.checked.every(k=>typeof k==="string"&&/^[a-f0-9]{64}$/.test(k)))state={site,channel,started:now,checked:[],pause_until:0};
 if(Number.isFinite(state.pause_until)&&state.pause_until>now)return {ok:true,status:"waiting",checked:0,verified:0};
 if(now-state.started>=RECONCILE_RENEW_MS)state={site,channel,started:now,checked:[],pause_until:0};
 const raw=await kvList(env,"deals_list"),done=new Set(state.checked),gate=await readChannelGate(env);
 const candidates=await Promise.all(raw.map(async(d,offset)=>({offset,key:await recordKey(d),legacy:!rawEvidenceCurrent(d,env,now,gate)||Date.now()-Date.parse(d.affiliate_checked_at)>=RECONCILE_RENEW_MS})));
 const candidate=candidates.find(x=>x.legacy&&!done.has(x.key));
 if(!candidate){state.pause_until=Math.max(now+86400000,state.started+RECONCILE_RENEW_MS);await env.DEALS_KV.put(RECONCILE_SCHEDULE_KEY,JSON.stringify(state));return {ok:true,status:"cycle_complete",checked:0,verified:0};}
 const out=await reconcileLegacy(env,candidate.offset,1,candidate.key,true);
 if(!out.ok){
   // Invalid/unapproved owner channel is not hammered. A changed record waits for next tick.
   if(out.error!=="record_changed_retry"){state.pause_until=now+RECONCILE_TTL_MS;await env.DEALS_KV.put(RECONCILE_SCHEDULE_KEY,JSON.stringify(state));}
   return {ok:false,status:out.error,checked:0,verified:0};
 }
 if(out.checked===1){state.checked=state.checked.filter(k=>candidates.some(x=>x.key===k));state.checked.push(candidate.key);}
 await env.DEALS_KV.put(RECONCILE_SCHEDULE_KEY,JSON.stringify(state));
 return {ok:true,status:"batch_complete",checked:out.checked,verified:out.verified};
}
async function reconcileRequest(req,env){
 let b;try{b=Object.fromEntries(new URLSearchParams(await boundedBody(req,1024)));}catch{return json({ok:false,error:"invalid_body"},400);}
 if(!/^\d{1,4}$/.test(b.offset||"0")||!/^\d$/.test(b.limit||"5"))return json({ok:false,error:"invalid_batch"},400);
 const offset=Number(b.offset||0),limit=Number(b.limit||5);
 if(limit<1||limit>5)return json({ok:false,error:"invalid_batch"},400);
 const out=await reconcileLegacy(env,offset,limit);return json(out,out.ok?200:422);
}
function duplicate(saved,ids,d){const t=norm(d.title);return ids.includes(d.id)||saved.some(x=>x.id===d.id||norm(x.title)===t||x.merchant_url===d.merchant_url||(x.url&&x.url===d.url));}
// Native Cuelinks publishing is an independent system; channel/bot permission
// alone is not a cutover. Neither flag is inferred from an approved channel.
function telegramTrackingTarget(raw,merchant,env,official=false){
 if(!merchant||!trackingUrl(raw))return false;
 const query=new URL(raw).searchParams;
 return query.getAll("url").length===1&&(official?officialMerchantUrl(query.get("url")):offerMerchant(raw,env))===merchant;
}
// Telegram autolinks inline URLs and usernames even in plain-text captions.
// Remove URI, domain and mention tokens from source copy; the only outbound
// destination supplied is the explicitly verified inline affiliate button.
function telegramCopy(raw,n){
 return clean(raw,n*4).replace(/(?:[a-z][a-z0-9+.-]*:\/\/|mailto:|www\.)[^\s]+/gi," ")
 .replace(/(?:[\p{L}\p{N}_@+.-]+\.)+[\p{L}]{2,}(?:[^\s]*)?/gu," ")
 .replace(/\B@[A-Za-z0-9_]{3,}/g," ").replace(/\s+/g," ").trim().slice(0,n);
}
function canonicalActivationTime(raw,now=Date.now()){
 if(typeof raw!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(raw))return null;
 const t=Date.parse(raw);if(!Number.isFinite(t)||t>now)return null;
 const exact=new Date(t).toISOString();return raw===exact||raw===exact.replace(".000Z","Z")?t:null;
}
function nativeOffTime(env,now=Date.now()){return canonicalActivationTime(env.TELEGRAM_NATIVE_OFF_AFTER,now);}
function telegramActivationTime(env,now=Date.now()){
 return env.TELEGRAM_PUBLISHER_MODE==="worker_coexist"?canonicalActivationTime(env.TELEGRAM_AUTOMATION_START_AFTER,now):nativeOffTime(env,now);
}
function coexistCampaigns(env){
 const raw=String(env.TELEGRAM_COEXIST_CAMPAIGN_IDS||"");if(!raw||!/^\d+(?:,\d+){0,19}$/.test(raw))return null;
 const ids=raw.split(",").map(channelNumber);return ids.every(Boolean)&&new Set(ids).size===ids.length?new Set(ids):null;
}
function coexistSeparated(env){return env.TELEGRAM_COEXIST_SOURCE_SEPARATION_CONFIRMED==="1"&&(!env.TELEGRAM_COEXIST_CAMPAIGN_IDS||!!coexistCampaigns(env));}
function telegramSourceAllowed(env,id){
 return env.TELEGRAM_PUBLISHER_MODE!=="worker_coexist"||coexistSeparated(env)&&(!env.TELEGRAM_COEXIST_CAMPAIGN_IDS||coexistCampaigns(env).has(channelNumber(id)));
}
function telegramMediaPermits(c,merchant,store,category,kind){
 if(!permits(c,"telegram",merchant,true,store,category))return false;
 const medium=kind==="coupon"?/^coupons?$/i:/^deals?$/i;
 return listHas(c.media?.allowed,medium)&&!listHas(c.media?.disallowed,medium);
}
function telegramPublisherReady(env){
 const exclusive=env.TELEGRAM_PUBLISHER_MODE==="worker"&&env.CUELINKS_NATIVE_AUTOPUBLISH_DISABLED==="1";
 const coexist=env.TELEGRAM_PUBLISHER_MODE==="worker_coexist"&&coexistSeparated(env);
 return (exclusive||coexist)&&typeof env.TELEGRAM_DELIVERY_DB?.prepare==="function"&&telegramActivationTime(env)!==null;
}
// An atomic, persistent receipt prevents another Worker invocation from attempting
// the same channel/offer or product. Reserve before delivery, and never release
// on an uncertain send (at-most-once, not exactly-once).
async function reserveTelegramDelivery(env,owned,d,merchant){
 if(!telegramPublisherReady(env))return "held";
 try{
  const key=await recordKey(productIdentity(merchant));
  const r=await env.TELEGRAM_DELIVERY_DB.prepare("INSERT OR IGNORE INTO telegram_delivery_receipts (channel_id,offer_id,merchant_key,attempted_at) VALUES (?1,?2,?3,?4)").bind(owned.id,d.id,key,new Date().toISOString()).run();
  return r?.success===true&&r.meta?.changes===1?"reserved":r?.success===true&&r.meta?.changes===0?"duplicate":"unavailable";
 }catch{return "unavailable";}
}
function exactDate(x){return typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;}
function freshTimedOffer(raw,now=Date.now()){
 const today=new Date(now).toISOString().slice(0,10),created=raw.created_at;
 if(!exactDate(raw.start_date)||!exactDate(raw.end_date)||raw.start_date>today||raw.end_date<today||typeof created!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(created))return false;
 const time=Date.parse(created);
 return Number.isFinite(time)&&time<=now&&time>=now-86400000;
}
// Independent, bounded GET-only diagnostic. It does not mint affiliate links,
// contact merchants/Telegram, reserve receipts or mutate the site. Counts are
// candidate eligibility, never a guarantee of affiliated conversion or stock.
async function telegramEligibilityDiagnostic(env,now=Date.now()){
 const budget={rateLimited:false},cutover=telegramActivationTime(env,now),credential=await verifyTelegramCredential(env,telegramHandle(env),budget);
 const result={status:budget.rateLimited?"rate_limited":"channel_unverified",fetched:0,fresh:0,media_candidates:0,conversion_verified:0,telegram_credential:credential};
 if(budget.rateLimited)return result;
 const owned=await checkOwnedTelegramChannel(env,budget);
 if(budget.rateLimited)return {...result,status:"rate_limited"};
 if(!owned)return result;
 const today=new Date(now).toISOString().slice(0,10),params=new URLSearchParams({valid_on:today,sort:"created_at",order:"desc",per_page:"50",channel_id:owned.id});
 const rows=await api(env,"/offers?"+params,{},budget);
 if(!Array.isArray(rows))return {...result,status:budget.rateLimited?"rate_limited":"offers_unavailable"};
 result.status=env.TELEGRAM_PUBLISHER_MODE==="worker_coexist"&&!coexistSeparated(env)?"eligibility_only_coexist_unconfirmed":cutover===null?"eligibility_only_cutover_unconfirmed":"eligibility_only";result.fetched=Math.min(rows.length,50);
 const seen=new Set(),cache=new Map();
 for(const x of rows.slice(0,50)){
  if(!x||!Number.isSafeInteger(Number(x.id))||Number(x.id)<=0||seen.has(String(x.id))||!isLive(x,today)||!officialPublicOffer({...x,id:"cue-"+String(x.id)},now)||!freshTimedOffer(x,now)||(cutover!==null&&Date.parse(x.created_at)<=cutover)||!channelPinnedTracking(x.tracking_url,owned.id))continue;
  seen.add(String(x.id));
  const merchant=offerMerchant(x.tracking_url,env),kind=offerKind(x),category=kind==="coupon"?"Coupons":detectCategory(x);
  if(!merchant||!telegramTrackingTarget(x.tracking_url,merchant,env)||!category||kind==="unknown"||!Number.isSafeInteger(Number(x.campaign_id))||Number(x.campaign_id)<=0||!merchantPolicy(merchant,"telegram",true,{},x.campaign_name)||!telegramSourceAllowed(env,x.campaign_id))continue;
  result.fresh++;
  if(cache.size>=8&&!cache.has(String(x.campaign_id)))continue;
  if(telegramMediaPermits(await campaign(env,x.campaign_id,cache,budget),merchant,x.campaign_name,category,kind))result.media_candidates++;
  if(budget.rateLimited)return {...result,status:"rate_limited"};
 }
 return result;
}
// Telegram ingestion is independent of website approval, and never writes
// website inventory or posted_ids. One attempted delivery per invocation;
// duplicate receipts can be skipped, uncertain outcomes never retried.
async function runTelegramOffers(env,now=Date.now()){
 return {status:"commission_review_required",fetched:0,fresh:0,media_candidates:0,conversion_verified:0,duplicates:0,telegram_credential:"not_checked"};
}
async function telegram(env,d,url,owned,credential,receiptMode=false){
 // Never send to the unverified opaque numeric secret; use only the exact
 // publicly registered handle from the approved Cuelinks channel check.
 const handle=telegramHandle(env);
 if(!commissionPolicy.commissionProofCurrent(d.commission_proof,commissionPolicy.commissionReviews(env.DLO_COMMISSION_REVIEWS_JSON),"telegram",String(d.id||"").replace(/^cue-/,""),d.campaign_id)||credential!=="verified"||!env.BOT_TOKEN||!handle||owned?.handle!==handle||!channelPinnedTracking(url,owned.id))return "skipped_not_configured";
 const body={chat_id:handle,text:"#Ad #Affiliate\n"+(telegramCopy(d.title,250)||"Merchant offer")+"\n"+(telegramCopy(d.price||d.discount,40)||"Check merchant terms")+(d.coupon_code?"\nCode: "+d.coupon_code:"")+"\n"+telegramCopy(d.store,100)+"\n"+telegramCopy(d.description,500),reply_markup:{inline_keyboard:[[{text:"View deal",url}]]}};
 if(d.image_url){body.photo=d.image_url;body.caption=body.text;delete body.text;}
 try{const r=await fetch("https://api.telegram.org/bot"+env.BOT_TOKEN+"/"+(d.image_url?"sendPhoto":"sendMessage"),{method:"POST",redirect:"error",signal:AbortSignal.timeout(5000),headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});const data=await r.json();if(!receiptMode)return r.ok&&data.ok?"sent":"error";const messageId=data?.result?.message_id;return r.ok&&data?.ok===true&&Number.isSafeInteger(messageId)&&messageId>0?{status:"sent",receipt_id:String(messageId)}:{status:"uncertain"};}catch{return receiptMode?{status:"uncertain"}:"error";}
}
const publishLock=new WeakMap();
async function locked(env,fn){const key=env.DEALS_KV;if(!key)throw Error("KV unavailable");const before=publishLock.get(key)||Promise.resolve();let release=()=>{};const lock=new Promise(r=>{release=()=>r(undefined);});publishLock.set(key,lock);await before;try{return await fn();}finally{release();if(publishLock.get(key)===lock)publishLock.delete(key);}}
async function publish(env,raw,cache,owned=null,legacyTelegram=false,preparedAffiliate=null,relayRefresh=false){
 if(!preparedAffiliate?.commission_proof||!commissionPolicy.commissionProofCurrent(preparedAffiliate.commission_proof,commissionPolicy.commissionReviews(env.DLO_COMMISSION_REVIEWS_JSON),"website",String(raw.id||"").replace(/^cue-/,""),raw.campaign_id))return {ok:false,error:"commission_review_required"};
 const kind=offerKind(raw),category=kind==="coupon"?"Coupons":kind==="sale"?"Sales":raw.source_offer_category||detectCategory(raw);if(kind==="unknown"||!category)return {ok:false,error:"unsupported_category"};
 owned=owned||await checkOwnedWebsiteChannel(env);if(!owned)return {ok:false,error:"website_channel_unverified"};
 const merchant=officialMerchantUrl(raw.merchant_url);if(!merchant||!sharedSource.campaignDomainMatches(cache.get(String(raw.campaign_id)),merchant))return {ok:false,error:"unsupported_merchant"};
 if(!merchantPolicy(merchant,"website",!!raw.automatic,{},raw.store))return {ok:false,error:"merchant_policy_excluded"};
 const id=clean(raw.id,120),title=clean(raw.title,250);if(!id||!title)return {ok:false,error:"invalid_deal"};
 if(ARCHIVED_OFFER_IDS.has(id)||raw.automatic&&!officialPublicOffer(raw))return {ok:false,error:"archived_or_unverified_source"};
 if(raw.campaign_id&&!permits(await campaign(env,raw.campaign_id,cache),"website",merchant,!!raw.automatic,raw.store,category))return {ok:false,error:"campaign_not_eligible"};
 return locked(env,async()=>{
   const saved=await kvList(env,"deals_list"),ids=await kvList(env,"posted_ids");
   const existing=relayRefresh?saved.find(x=>x?.id===id&&x.merchant_url===merchant&&String(x.campaign_id)===String(raw.campaign_id)&&Number.isSafeInteger(x.source_relay_expires_ms)&&Date.parse(x.source_offer_checked_at)<Date.parse(raw.source_offer_checked_at)):null;
   if(relayRefresh&&!existing)return {ok:false,error:"refresh_not_eligible"};
   if(!existing&&duplicate(saved,ids,{id,title,merchant_url:merchant,url:raw.url}))return {ok:false,error:"duplicate"};
   const affiliate=preparedAffiliate||await convert(env,merchant,"website",cache,raw.campaign_id,owned,!!raw.automatic,raw.store,category);
   if(!affiliate||preparedAffiliate&&(!channelPinnedTracking(affiliate.url,owned.id)||!telegramTrackingTarget(affiliate.url,merchant,env,true)||String(affiliate.campaign_id)!==String(raw.campaign_id)))return {ok:false,error:"affiliate_unverified"};
   const f=priceFields(raw);if(kind!=="product")f.price="";
   const d={id,title,category,...(raw.source_offer_kind?{source_offer_kind:raw.source_offer_kind,source_offer_category:raw.source_offer_category}:{}),offer_type:raw.offer_type==="coupon"?"coupon":"deal",coupon_code:kind==="coupon"?couponCode(raw.coupon_code):"",store:clean(raw.store,100)||new URL(merchant).hostname,region:raw.source_market_verified?raw.region:raw.region==="Worldwide"?"Worldwide":"India",...(raw.source_market_verified?{market:raw.market,currency:raw.currency,source_market_verified:true}:{}),description:clean(raw.description,500),image_url:imageUrl(raw.image_url),added_at:new Date().toISOString().slice(0,10),...f,discount_price:raw.discount_price??null,original_price:raw.original_price??null,percent_off:raw.percent_off??null,terms:clean(raw.terms,600),end_date:/^\d{4}-\d{2}-\d{2}$/.test(raw.end_date||"")?raw.end_date:"",price_source:f.price?"cuelinks_discount_price":"",affiliate_verified:true,affiliate_checked_at:raw.source_relay_expires_ms!=null?raw.source_offer_checked_at:new Date().toISOString(),...(raw.source_relay_expires_ms!=null?{source_relay_expires_ms:raw.source_relay_expires_ms}:{}),affiliate_channel_id:owned.id,affiliate_site:owned.site,affiliate_campaign_access:affiliate.campaign_access,commission_proof:affiliate.commission_proof,url:affiliate.url,merchant_url:merchant,campaign_id:affiliate.campaign_id,...(raw.automatic?{source_offer_created_at:raw.created_at,source_offer_start_date:raw.start_date,...(raw.source_market_verified?{source_offer_verified_mode:raw.source_offer_verified_mode,source_offer_checked_at:raw.source_offer_checked_at,source_offer_updated_at:raw.source_offer_updated_at}:{})}:{})};
   if(raw.automatic&&kind==="product"&&!d.image_url&&raw.source_relay_expires_ms==null)return {ok:false,error:"missing_product_image"};
   const gate=await readChannelGate(env);if(!rawEvidenceCurrent(d,env,Date.now(),gate))return {ok:false,error:"website_channel_unverified"};
   if(existing){
    if(duplicate(saved.filter(x=>x.id!==id),ids.filter(x=>x!==id),d))return {ok:false,error:"duplicate"};
    await env.DEALS_KV.put("deals_list",JSON.stringify(saved.map(x=>x.id===id?{...d,added_at:existing.added_at}:x)));
    return {ok:true,deal:publicDeal(d,env,gate),results:{website_kv:"refreshed",telegram:"disabled",facebook:"disabled"}};
   }
   if(duplicate(saved,ids,d))return {ok:false,error:"duplicate"};
   // Mark saved before any delivery; never automatically repeat a post after uncertain outcome.
   await env.DEALS_KV.put("deals_list",JSON.stringify([...saved.filter(x=>ARCHIVED_OFFER_IDS.has(x?.id)),...[...saved.filter(x=>!ARCHIVED_OFFER_IDS.has(x?.id)),d].slice(-MAX_SAVED_DEALS)]));
   await env.DEALS_KV.put("posted_ids",JSON.stringify([...ids.filter(x=>ARCHIVED_OFFER_IDS.has(x)),...[...ids.filter(x=>!ARCHIVED_OFFER_IDS.has(x)),id].slice(-500)]));
   let tg="skipped_publisher_hold";

   return {ok:true,deal:publicDeal(d,env,gate),results:{website_kv:"saved",telegram:tg,facebook:"disabled",affiliated_check:"eligible"}};
 });
}
// Fetch public merchant HTML only on allow-listed merchant origins; no tracking-link clicks,
// no redirects to arbitrary hosts, no bot-detection workaround, and a bounded response.
async function productImage(raw,env){
 let url=merchantUrl(raw,env);
 for(let i=0;url&&i<3;i++){
  try{
   const res=await fetch(url,{redirect:"manual",signal:AbortSignal.timeout(5000),headers:{Accept:"text/html"}});
   if([301,302,303,307,308].includes(res.status)){const next=res.headers.get("Location");url=next?merchantUrl(new URL(next,url).href,env):null;continue;}
   if(!res.ok||!(res.headers.get("Content-Type")||"").includes("text/html")||!res.body)return "";
   const rd=res.body.getReader(),decoder=new TextDecoder();let str="",size=0;
   try{while(size<128000){const {done,value}=await rd.read();if(done)break;const part=value.subarray(0,128000-size);str+=decoder.decode(part,{stream:true});size+=part.byteLength;}}finally{await rd.cancel().catch(()=>{});rd.releaseLock();}
   for(const tag of str.match(/<meta\s[^>]*>/gi)||[]){
    if(!/(?:property|name)\s*=\s*["'](?:og:image|twitter:image)["']/i.test(tag))continue;
    const m=tag.match(/content\s*=\s*["']([^"']+)["']/i);if(m){const img=imageUrl(new URL(m[1].replace(/&amp;/g,"&"),url).href);if(img)return img;}
   }return "";
  }catch{return "";}
 }return "";
}
async function runOffers(env,legacyTelegram=false){
 return {ok:false,error:"commission_review_required"};
}
const b64=x=>btoa(String.fromCharCode(...new Uint8Array(x))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
async function sign(secret,value){const key=await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return b64(await crypto.subtle.sign("HMAC",key,encoder.encode(value)));}
function configured(env){return typeof env.ADMIN_SECRET==="string"&&env.ADMIN_SECRET.length>=32;}
async function authenticated(req,env){
 if(!configured(env))return false;
 const auth=req.headers.get("Authorization")||"";
 if(auth.startsWith("Bearer ")&&timingEq(auth.slice(7),env.ADMIN_SECRET))return true;
 const match=(req.headers.get("Cookie")||"").match(/(?:^|;\s*)dlo_admin=([^;]+)/);
 if(!match)return false;
 const [exp,nonce,sig,...rest]=match[1].split(".");
 if(rest.length||!/^\d{10}$/.test(exp)||!/^[-_a-zA-Z0-9]{20,50}$/.test(nonce||"")||!sig)return false;
 const now=Math.floor(Date.now()/1000);if(Number(exp)<now||Number(exp)>now+7200)return false;
 return timingEq(sig,await sign(env.ADMIN_SECRET,exp+"."+nonce));
}
function sameOrigin(req){const o=req.headers.get("Origin");return o===new URL(req.url).origin;}
function json(body,status=200,extra={}){return new Response(safeJson(body),{status,headers:{...headers,"Content-Type":"application/json; charset=utf-8",...extra}});}
function html(body,status=200,extra={}){return new Response(body,{status,headers:{...headers,"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; img-src https:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'; script-src 'none'",...extra}});}
const loginHtml='<meta name="robots" content="noindex,nofollow"><title>Owner sign in</title><h1>Owner sign in</h1><form method="post" action="/admin/login"><label>Password <input type="password" name="password" required autocomplete="current-password"></label><button>Sign in</button></form>';
const adminControls='<section class="panel"><h2>Publish a deal</h2><p>Only approved merchant URLs are accepted. Every new purchase link is validated through the owner Cuelinks account.</p><form method="post" action="/admin/publish"><label>Title <input name="title" required maxlength="250"></label><label>Product merchant URL <input type="url" name="url" required maxlength="3000"></label><label>Store <input name="store" maxlength="100"></label><label>Photo HTTPS URL (optional) <input type="url" name="image_url" maxlength="3000"></label><label>Description <textarea name="description" maxlength="500"></textarea></label><button>Publish verified deal</button></form><form method="post" action="/admin/run"><button>Run eligible offers</button></form><hr><h2>Reconcile legacy affiliate links</h2><p>Verify up to five existing rows with your approved website channel. No Telegram or Facebook posts and no raw deal changes.</p><form method="post" action="/admin/reconcile"><label>Start offset (use next_offset from the previous result)<input type="number" name="offset" min="0" max="9999" value="0"></label><label>Batch size<input type="number" name="limit" min="1" max="5" value="5"></label><button>Verify existing affiliate links</button></form></section>';
function adminDashboard(raw,posted,env){
 const records=raw.map(value=>{
  const d=value&&typeof value==="object"&&!Array.isArray(value)?value:{};
  const pub=publicDeal(d,env),id=clean(d.id,120),expiry=/^\d{4}-\d{2}-\d{2}$/.test(d.end_date||"")?d.end_date:"";
  const expired=!!expiry&&expiry<new Date().toISOString().slice(0,10);
  const eligible=!!pub?.url, source=id.startsWith("cue-")?"Cuelinks offer":id.startsWith("manual-")?"Owner manual":"Legacy/imported";
  const status=ARCHIVED_OFFER_IDS.has(id)?"Archived — private history":eligible?(pub?.public_offer_verified?"Verified affiliate":"Verified affiliate — private history"):expired?"Expired":pub?"Unverified affiliate":"Not publicly listed";
  return {id,title:clean(d.title,250)||"Untitled legacy record",store:clean(d.store,100)||"—",category:pub?.category||"Not classified",price:pub?.price||pub?.discount||"Not established",source,added:/^\d{4}-\d{2}-\d{2}$/.test(d.added_at||"")?d.added_at:"—",expiry:expiry||"—",status,url:eligible?pub.url:"",eligible,public:pub?.public_offer_verified===true};
 });
 const verified=records.filter(x=>x.eligible).length, listed=records.filter(x=>x.public).length;
 const last=records.map(x=>x.added).filter(x=>x!=="—").sort().at(-1)||"Not recorded";
 const cats=CATS.map(cat=>({cat,count:records.filter(x=>x.category===cat).length})).filter(x=>x.count);
 const rows=[...records].reverse().map(d=>'<tr><td><strong>'+esc(d.title)+'</strong><small>'+esc(d.id)+'</small></td><td>'+esc(d.store)+'</td><td>'+esc(d.category)+'</td><td>'+esc(d.source)+'</td><td>'+esc(d.price)+'</td><td>'+esc(d.added)+'</td><td>'+esc(d.expiry)+'</td><td><span class="'+(d.eligible?"good":"warn")+'">'+esc(d.status)+'</span>'+ (d.url?'<br><a href="'+esc(d.url)+'" target="_blank" rel="nofollow sponsored noopener noreferrer">Affiliate link</a>':'')+'</td></tr>').join("");
 return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>DLO Deals owner dashboard</title><style>body{margin:0;padding:1rem;background:#f3f6fa;color:#152039;font:16px system-ui}main{max-width:1200px;margin:auto}header{display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap}h1{margin:.5rem 0}p{color:#475569}button{background:#173e67;color:white;border:0;padding:.7rem 1rem;border-radius:.55rem;font:inherit;cursor:pointer}header button{background:#475569}.summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:.8rem}.stat,.panel{border:1px solid #d8e0eb;background:#fff;border-radius:12px;padding:1rem;margin:1rem 0;box-shadow:0 2px 4px #1624450b}.stat strong{display:block;font-size:1.8rem;color:#173e67}.stat span,small{display:block;color:#64748b;font-size:.8rem}.table-wrap{overflow-x:auto}table{border-collapse:collapse;width:100%;min-width:870px;text-align:left}th,td{padding:.75rem;border-bottom:1px solid #e2e8f0;vertical-align:top}th{background:#edf2f8}td:first-child{min-width:190px}.good,.warn{font-size:.8rem;padding:.3rem .5rem;border-radius:6px;display:inline-block;background:#e6f4ea;color:#175d36}.warn{background:#fff3d6;color:#88480b}a{color:#125494}label{display:block;margin:.75rem 0}input,textarea{display:block;box-sizing:border-box;width:100%;max-width:650px;padding:.6rem;border:1px solid #a4b3c4;border-radius:6px;font:inherit}form{margin:.8rem 0}.bars{display:flex;flex-wrap:wrap;gap:.5rem}.bar{background:#e9eff7;border-radius:6px;padding:.5rem}.bar b{color:#173e67}</style><main><header><div><h1>DLO Deals owner dashboard</h1><p>Private inventory and affiliate health</p></div><form method="post" action="/admin/logout"><button>Sign out</button></form></header><div class="summary">'
 +[['Stored records',records.length],['Publicly listed',listed],['Verified links',verified],['Unverified, expired or hidden',records.length-listed],['Dedup history IDs',posted.length],['Last added',last]].map(([label,value])=>'<div class="stat"><strong>'+esc(value)+'</strong><span>'+esc(label)+'</span></div>').join("")+'</div><section class="panel"><h2>Inventory by category</h2><div class="bars">'+(cats.map(x=>'<div class="bar">'+esc(x.cat)+' <b>'+x.count+'</b></div>').join("")||'No classified items')+'</div><p>Traffic, clicks, conversions and commission earnings are not collected by this Worker; these counts are inventory health, not claimed earnings or website traffic.</p></section><section class="panel"><h2>All stored items</h2><div class="table-wrap"><table><thead><tr><th>Deal and ID</th><th>Store</th><th>Category</th><th>Source</th><th>Price / offer</th><th>Added</th><th>Expires</th><th>Link status</th></tr></thead><tbody>'+ (rows||'<tr><td colspan="8">No stored items.</td></tr>') +'</tbody></table></div></section>'+adminControls+'</main></html>';
}
// Best-effort per-isolate throttling; use an optional edge rate-limiting binding or Access
// for cross-isolate protection. No writes to KV and no raw address persisted.
const loginAttempts=new Map();
async function allowLogin(req,env){
 const ip=req.headers.get("CF-Connecting-IP")||"unknown", key=await sign(env.ADMIN_SECRET,"login:"+ip);
 if(env.ADMIN_LOGIN_RATE_LIMITER){
  try{if(!(await env.ADMIN_LOGIN_RATE_LIMITER.limit({key})).success)return false;}catch{return false;}
 }
 const now=Date.now();
 for(const [k,v] of loginAttempts)if(now-v.start>=60000)loginAttempts.delete(k);
 let entry=loginAttempts.get(key);
 if(!entry){if(loginAttempts.size>=2000)return false;entry={start:now,count:0};loginAttempts.set(key,entry);}
 if(entry.count>=8)return false;
 entry.count++;return true;
}

const noindex={"X-Robots-Tag":"noindex, nofollow"};
async function boundedBody(req,max=12000){
 const len=Number(req.headers.get("Content-Length"));if(len>max)throw Error("request_too_large");
 if(!req.body)throw Error("body_required");const rd=req.body.getReader();let total=0,parts=[];
 try{for(;;){const {done,value}=await rd.read();if(done)break;total+=value.byteLength;if(total>max){await rd.cancel();throw Error("request_too_large");}parts.push(value);}}finally{rd.releaseLock();}
 const merged=new Uint8Array(total);let off=0;for(const a of parts){merged.set(a,off);off+=a.byteLength;}return new TextDecoder().decode(merged);
}
async function manual(req,env,form){
 let b;try{const raw=await boundedBody(req);b=form?Object.fromEntries(new URLSearchParams(raw)):JSON.parse(raw);}catch{return json({ok:false,error:"invalid_body"},400);}
 if(!b||typeof b!=="object"||Array.isArray(b)||["title","url","description","store","image_url"].some(k=>b[k]!==undefined&&typeof b[k]!=="string")||!clean(b.title,250)||!merchantUrl(b.url,env)||trackingUrl(b.url)||String(b.title).length>250||String(b.description||"").length>500||String(b.store||"").length>100||(b.image_url&&!imageUrl(b.image_url))||b.link_mode==="direct")return json({ok:false,error:"invalid_deal"},400);
 const d={id:"manual-"+crypto.randomUUID(),title:b.title,merchant_url:b.url,store:b.store,image_url:b.image_url,description:b.description,region:"India"};
 const o=await publish(env,d,new Map());return json(o,o.ok?200:o.error==="duplicate"?409:422);
}
function renderHome(deals,site,selected){
 const cards=[...deals].reverse().map(d=>'<article id="'+esc(d.id)+'"><h2>'+esc(d.title)+'</h2>'+(d.image_url?'<img loading="lazy" src="'+esc(d.image_url)+'" alt="'+esc(d.title)+'">':'')+'<p>'+esc(d.store)+' • '+esc(d.category)+'</p><p>'+esc(d.price||d.discount||"Check merchant terms")+'</p><p>'+esc(d.description)+'</p>'+(d.url?'<a href="'+esc(d.url)+'" target="_blank" rel="nofollow sponsored noopener noreferrer">View verified affiliate deal →</a>':'<p>Affiliate link unavailable — not verified</p>')+'</article>').join("");
 return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>DLO Deals — Discount Loot Offers</title><link rel="canonical" href="'+esc(site)+'/"><style>body{font:16px system-ui;margin:2rem auto;max-width:1080px;padding:1rem;color:#172033;background:#f5f7fb}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(245px,1fr));gap:1rem}article{background:white;border:1px solid #dce2eb;padding:1rem;border-radius:12px}img{width:100%;max-height:220px;object-fit:contain}a{color:#b54708}article:target{outline:3px solid #ea580c}</style><h1>DLO Deals</h1><p>Affiliate disclosure: We may earn a commission from eligible purchases. Prices and availability may change; check the store.</p>'+(selected?'<p><a href="#'+esc(selected)+'">Jump to requested deal</a></p>':'')+'<main>'+cards+'</main></html>';
}
function migrationTarget(site,query){
 const target=new URL("/",site);
 for(const name of ["deal","id"]){
   const value=query.get(name);if(value&&/^[A-Za-z0-9_-]{1,120}$/.test(value))target.searchParams.set(name,value);
 }
 for(const name of ["q","search"]){
   const value=query.get(name);if(value&&value.length<=160&&!/[\x00-\x1f\x7f]/.test(value))target.searchParams.set(name,value);
 }
 const category=query.get("category");if(category&&[...CATS,"Coupons"].includes(category))target.searchParams.set("category",category);
 return target.href;
}
function renderRSS(deals,site){return '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>DLO Deals</title><link>'+esc(site+'/')+'</link><description>Product offers — check current merchant terms</description>'+[...deals].reverse().filter(x=>x.url).slice(0,30).map(d=>'<item><title>'+esc(d.title)+'</title><link>'+esc(site+'/?deal='+encodeURIComponent(d.id))+'</link><guid isPermaLink="false">'+esc(d.id)+'</guid><description>'+esc(d.description)+'</description></item>').join("")+'</channel></rss>';}

function facebookConfig(env){
 let reviewedCampaigns={};
 try{const raw=String(env.FB_REVIEWED_CAMPAIGNS_JSON||"");if(raw.length>5000)return null;reviewedCampaigns=JSON.parse(raw||"{}");if(!reviewedCampaigns||typeof reviewedCampaigns!=="object"||Array.isArray(reviewedCampaigns))return null;}catch{return null;}
 return {enabled:env.ENABLE_FACEBOOK_PUBLISHING==="1",channelId:Number(env.CUELINKS_FACEBOOK_CHANNEL_ID),sourceUrl:facebookPublisher.FB_SOURCE_URL,enabledAfter:env.FB_AUTOMATION_START_AFTER,cueKey:env.CUELINKS_API_KEY,pageToken:env.FB_PAGE_ACCESS_TOKEN,appToken:env.FB_APP_ACCESS_TOKEN,graphPageId:String(env.FB_GRAPH_PAGE_ID||""),appId:String(env.FB_APP_ID||""),graphVersion:env.FB_GRAPH_VERSION,pageMappingVerified:env.FB_PAGE_MAPPING_VERIFIED==="1",reviewedCampaigns,officialSource:true,commissionReviews:commissionPolicy.commissionReviews(env.DLO_COMMISSION_REVIEWS_JSON),merchantHosts:env.MERCHANT_HOSTS||"",allowOngoing:env.ENABLE_VALID_ONGOING_OFFERS==="1"};
}
// Facebook-only bounded snapshot. No Website/Telegram source selection changes.
// Exclude durable lane/receipt duplicates before provider calls; reservation remains authoritative.
const FB_SLOT_RANK_LIMIT=3;
async function facebookCandidateSnapshot(db,cfg,now,slot,allowOngoing){
 const lane="facebook:"+facebookPublisher.FB_CUE_CHANNEL_ID+":"+cfg.graphPageId;
 const dayStart=Math.floor((now+19800000)/86400000)*86400000-19800000;
 const state=await db.prepare("SELECT state,retry_at FROM facebook_publish_lane WHERE lane=?").bind(lane).first();
 if(state&&(state.state!=="ready"||Number(state.retry_at)>now))return [];
 const cap=await db.prepare("SELECT COUNT(*) n, SUM(CASE WHEN attempted_at>=? AND attempted_at<? THEN 1 ELSE 0 END) in_slot FROM facebook_publish_receipts WHERE lane=? AND attempted_at>=? AND attempted_at<?").bind(slot,slot+300000,lane,dayStart,dayStart+86400000).first();
 if(!cap||!Number.isSafeInteger(Number(cap.n))||Number(cap.n)>=3||Number(cap.in_slot)>0)return [];
 const day=new Date(now).toISOString().slice(0,10);
 const result=await db.prepare("SELECT s.*,j.destination FROM dlo_lane_jobs j JOIN dlo_source_offers s ON s.offer_id=j.offer_id WHERE j.destination='facebook' AND j.state='queued' AND j.next_attempt_ms<=? AND ((s.created_ms>=? AND s.created_ms>=?) OR ?=1) AND s.valid_from<=? AND s.valid_until>=? AND json_extract(s.metadata_json,'$.kind')='product' AND COALESCE(json_extract(s.metadata_json,'$.coupon_code'),'')='' AND NOT EXISTS(SELECT 1 FROM dlo_lane_jobs r WHERE r.destination='facebook' AND r.merchant_key=j.merchant_key AND r.state IN ('reserved','published','uncertain')) AND NOT EXISTS(SELECT 1 FROM facebook_publish_receipts f WHERE f.lane=? AND (f.offer_id=CAST(s.offer_id AS TEXT) OR f.merchant_digest=s.merchant_key)) ORDER BY j.next_attempt_ms ASC,s.offer_id ASC LIMIT ?").bind(now,PUBLIC_SOURCE_CUTOFF,now-86400000,allowOngoing?1:0,day,day,lane,FB_SLOT_RANK_LIMIT).all();
 if(result?.success!==true||!Array.isArray(result.results)||result.results.length>FB_SLOT_RANK_LIMIT)return [];
 return result.results.flatMap(row=>{try{return [{...row,metadata:JSON.parse(row.metadata_json)}];}catch{return [];}});
}
function facebookCandidateFromSource(source){
 const metadata=source?.metadata;
 if(!metadata||metadata.kind!=="product"||metadata.coupon_code||typeof metadata.source_created_at!=="string"||!Number.isFinite(source.updated_ms))return null;
 return {offerId:source.offer_id,campaignId:source.campaign_id,kind:"deal",createdAt:metadata.source_created_at,merchantUrl:source.merchant_url,sourceRevision:{updatedMs:source.updated_ms,validFrom:source.valid_from,validUntil:source.valid_until}};
}
function sameFacebookSource(fresh,source){
 return !!fresh&&fresh.metadata.kind==="product"&&!fresh.metadata.coupon_code&&fresh.offer_id===source.offer_id&&fresh.campaign_id===source.campaign_id&&fresh.merchant_url===source.merchant_url&&fresh.merchant_key===source.merchant_key&&fresh.created_ms===source.created_ms&&fresh.updated_ms===source.updated_ms&&fresh.valid_from===source.valid_from&&fresh.valid_until===source.valid_until&&JSON.stringify(fresh.metadata)===JSON.stringify(source.metadata);
}
async function runSharedFacebook(env,now=Date.now()){
 const destination="facebook",db=env.DLO_SHARED_DB,cfg=facebookConfig(env),slot=facebookReceipts.facebookSlot(now);
 if(!cfg?.enabled||!slot)return {destination,status:"publisher_hold"};
 if(!sharedAvailable(env)||!await sharedSource.destinationReady(db,destination,now))return {destination,status:"backoff"};
 const sources=await facebookCandidateSnapshot(db,cfg,now,slot,env.ENABLE_VALID_ONGOING_OFFERS==="1");
 if(!sources.length)return {destination,status:"no_candidate"};
 let providerPause=0,providerReason="";
 const fetcher=async(url,opts)=>{
  const r=await fetch(url,opts);
  if(new URL(url).origin==="https://developers.cuelinks.com"){
   if(r.status===429){providerPause=300000;providerReason="rate_limited";}
   else if(r.status===401||r.status===403){providerPause=86400000;providerReason="auth_denied";}
  }
  return r;
 };
 const prepared=[],contexts=new Map();
 for(const source of sources){
  if(providerPause||facebookReceipts.facebookSlot(Date.now())!==slot)break;
  const candidate=facebookCandidateFromSource(source);if(!candidate)continue;
  /** @type {Awaited<ReturnType<typeof sharedSource.normalizeOffer>>} */
  let current=/** @type {Awaited<ReturnType<typeof sharedSource.normalizeOffer>>} */ (null);
  const validate=async official=>{
   const fresh=await sharedSource.normalizeOffer(official,{...normalizationOptions(env),now:Date.now(),sourceDestination:destination});
   if(!sameFacebookSource(fresh,source))return false;
   current=fresh;return true;
  };
  const checked=await facebookPublisher.preflightFacebookCandidate(candidate,cfg,fetcher,Date.now(),validate);
  if(providerPause){await sharedSource.backoffLane(db,"cuelinks",providerReason,Math.max(providerPause,(checked.retryAt||now)-now),now);return {destination,status:providerReason};}
  if(checked.status!=="eligible"){
   if(["configuration_hold","owned_channel_not_approved","owned_channel_unavailable"].includes(checked.reason)){
    await sharedSource.backoffLane(db,"facebook","channel_unverified",Math.max(300000,(checked.retryAt||now+3600000)-now),now);return {destination,status:"publisher_hold"};
   }
   await sharedSource.deferLaneOffer(db,destination,source.offer_id,"publisher_hold",Math.max(300000,(checked.retryAt||now+3600000)-now),now);
   continue;
  }
  if(!current||checked.merchantDigest!==source.merchant_key)continue;
  const checkedAt=Date.now();
  prepared.push({...current,proof:{destination,market:checked.market,offer_id:current.offer_id,campaign_id:current.campaign_id,merchant_key:current.merchant_key,updated_ms:current.updated_ms,checked_ms:checkedAt,source_verified:true,market_verified:true,facebook_verified:true,affiliate_verified:true,commission_positive_verified:true,dedup_clear:true},...(checked.customerValue?{customer_value:checked.customerValue}:{})});
  contexts.set(current.offer_id,{source,candidate,validate});
 }
 const ranked=facebookRanking.rankFacebookCandidates(prepared,{now:Date.now(),limit:1});
 if(ranked.status!=="ok"||facebookReceipts.facebookSlot(Date.now())!==slot)return {destination,status:"no_candidate"};
 const best=ranked.ranked[0],ctx=contexts.get(best?.offer_id);
 if(!ctx)return {destination,status:"no_candidate"};
 const {source,candidate,validate}=ctx;
 // Recheck one winner's exact current source, terms, channel, Graph identity and own
 // affiliate conversion, then let the original atomic claim/reserve/finish enforce cap.
 const result=await facebookPublisher.runFacebookPublisher(candidate,cfg,facebookReceipts.createFacebookReceiptStore(db),fetcher,Date.now(),validate);
 if(providerPause)await sharedSource.backoffLane(db,"cuelinks",providerReason,Math.max(providerPause,(result.retryAt||now)-now),now);
 if(result.status==="published"||result.status==="uncertain"){
  const receipt=result.status==="published"&&typeof result.postId==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(result.postId)?result.postId:null;
  await db.prepare("UPDATE dlo_lane_jobs SET state=?,receipt_id=?,reason=? WHERE destination='facebook' AND offer_id=? AND state='queued'").bind(receipt?"published":"uncertain",receipt,receipt?"":"delivery_uncertain",source.offer_id).run();
 }else{
  await sharedSource.deferLaneOffer(db,destination,source.offer_id,"publisher_hold",Math.max(300000,(result.retryAt||now)-now),now);
 }
 return {destination,status:result.status,ranking_mode:ranked.mode,ranking_candidates:ranked.eligible_count};
}

function sharedEnabled(env){return env.ENABLE_SHARED_DEAL_SOURCE==="1";}
function sharedAvailable(env){return sharedEnabled(env)&&typeof env.DLO_SHARED_DB?.prepare==="function"&&typeof env.DLO_SHARED_DB?.batch==="function";}
function configuredSourceDestinations(env){const out=["telegram"];if(configuredChannel(env)===String(sharedSource.TARGETS.website.cid)&&canonicalSite(env)==="https://demo-shop.pages.dev")out.push("website");if(String(env.CUELINKS_FACEBOOK_CHANNEL_ID||"")===String(sharedSource.TARGETS.facebook.cid))out.push("facebook");return out;}
function officialClassification(x,merchant){
 const title=clean(x.title,250),copy=[title,x.description,x.terms].join(" ");
 if(!title||DIGITAL.test(copy)||/\b(?:gift card|cashback|adult toy|sex toy|porn|casino|gambling|tobacco|cigarette|digital voucher|software|streaming|membership)\b/i.test(copy))return null;
 if(x.offer_type==="coupon")return couponCode(x.coupon_code)?{kind:"coupon",category:"Coupons"}:null;
 if(x.offer_type!=="deal"||x.coupon_code)return null;
 const u=safeUrl(merchant),parts=u?.pathname.split("/").filter(Boolean).map(v=>{try{return decodeURIComponent(v).toLowerCase();}catch{return "";}})||[];
 const generic=/\b(?:site[ -]?wide|store[ -]?wide|all orders|any order|first order|entire (?:range|collection|store)|all products|all items|all categories|selected items|selected products)\b/i.test(title);
 const words=new Set(norm(title).split(" ").filter(w=>w.length>=3&&/[a-z]/.test(w)&&!/^(?:the|and|for|with|off|sale|deal|buy|new|free|offer|upto|only|flat|save|discount|extra|limited|online|exclusive|order|shop)$/.test(w)));
 const explicit=parts.some((v,i)=>/^(?:products?|items?|p|dp|sku)$/.test(v)&&i<parts.length-1)||u&&[...u.searchParams].some(([k,v])=>/^(?:sku|pid|product_id|productid|item_id|itemid|variant)$/i.test(k)&&/^[A-Za-z0-9_-]{3,80}$/.test(v));
 const slug=norm(parts.at(-1)).split(" ").filter(w=>w.length>=3&&words.has(w)).length>=2;
 const structured=Array.isArray(x.categories)&&x.categories.length>0&&x.categories.length<=24&&x.categories.every(c=>Number.isSafeInteger(c?.id)&&c.id>0&&typeof c.name==="string"&&c.name.trim())&&x.categories.some(c=>!["shopping","other","deals"].includes(norm(c.name)));
 const category=detectCategory(x);
 if(!generic&&words.size>=2&&(explicit||slug)&&(structured||category&&offerKind(x)==="product"))return {kind:"product",category:category||"Other Deals"};
 return {kind:"sale",category:"Sales"};
}
function normalizationOptions(env){return {normalizeMerchant:officialMerchantUrl,safeImageUrl:imageUrl,classify:officialClassification};}
// Narrow authenticated intake only. Explicitly separate ingest from publication;
 // the relay route never invokes a publisher, external fetch, admin session or KV.
function sourceRelayEnabled(env){return sharedAvailable(env)&&env.ENABLE_DLO_SOURCE_RELAY==="1"&&env.DLO_SAFE_ROLLBACK!=="1";}
function sourceRelayCommission(env){return async(c,metadata,offer,destination,now)=>!!await commissionPolicy.reviewedPositiveCommission({campaign:c,offer,destination,reviews:commissionPolicy.commissionReviews(env.DLO_COMMISSION_REVIEWS_JSON),now});}
function sourceRelayOptions(env){
 return {
  enabled:sourceRelayEnabled(env),secret:env.DLO_SOURCE_RELAY_SECRET,db:env.DLO_SHARED_DB,
  normalizeOptions:normalizationOptions(env),commissionEligible:sourceRelayCommission(env),
  permits:sharedSourcePolicy,allowOngoing:env.ENABLE_VALID_ONGOING_OFFERS==="1",
  // Destination switches and exact owner configuration; Telegram stays GitHub-only.
  deliveryPolicy:d=>d==="website"&&env.ENABLE_DLO_RELAY_WEBSITE_PROOFS==="1"&&configuredChannel(env)===String(sharedSource.TARGETS.website.cid)&&canonicalSite(env)===new URL(sharedSource.TARGETS.website.source).origin||d==="facebook"&&env.ENABLE_DLO_RELAY_FACEBOOK_PROOFS==="1"&&env.ENABLE_FACEBOOK_PUBLISHING==="1"&&env.FB_PAGE_MAPPING_VERIFIED==="1"&&String(env.CUELINKS_FACEBOOK_CHANNEL_ID)===String(sharedSource.TARGETS.facebook.cid),
  activationFor:d=>d==="telegram"?telegramActivationTime(env):PUBLIC_SOURCE_CUTOFF
 };
}
function sharedSourcePolicy(c,destination,merchant,metadata){
 const lists=[c?.media?.allowed,c?.media?.disallowed,c?.platforms?.allowed,c?.platforms?.disallowed];
 if(lists.some(xs=>!Array.isArray(xs)||xs.some(v=>typeof v!=="string"||!v.trim())))return false;
 const forbidden=destination==="telegram"?/\b(?:telegram|social media|social networking|api|all)\b/i:/\b(?:api|all)\b/i;
 if(c.media.disallowed.some(v=>forbidden.test(v))||c.platforms.disallowed.some(v=>/^(?:all|web|mobile web|desktop web)$/i.test(v.trim())))return false;
 if(!sharedSource.resolveOfferMarket(c,metadata)||!sharedSource.campaignDomainMatches(c,merchant))return false;
 if(destination==="telegram")return telegramMediaPermits(c,merchant,metadata.store,metadata.category,metadata.kind);
 if(destination==="facebook")return metadata.kind==="product"&&!metadata.coupon_code&&c.social_media_publishers_allowed===true&&c.deeplink_allowed===true&&listHas(c.media.allowed,/^(?:facebook|facebook organic|organic facebook)$/i)&&listHas(c.media.allowed,/^deals?$/i)&&!listHas(c.media.disallowed,/\b(?:facebook|social media|social networking|deals?|api|all)\b/i)&&listHas(c.platforms.allowed,/^(?:web|mobile web|desktop web)$/i);
 if(destination!=="website"||!permits(c,"website",merchant,true,metadata.store,metadata.category))return false;
 const medium=metadata.kind==="coupon"?/^coupons?$/i:/^deals?$/i;
 return listHas(c.media?.allowed,medium)&&!listHas(c.media?.disallowed,medium);
}
// Relay consumer mode never makes direct Cuelinks calls or Worker Telegram sends.
function relayConsumerMode(env){return env.ENABLE_DLO_RELAY_CONSUMERS==="1";}
async function loadCurrentRelay(env,destination,source){
 const opts=sourceRelayOptions(env);if(!opts.enabled||!relayConsumerMode(env))return null;
 return sourceRelay.loadRelayProof(env.DLO_SHARED_DB,destination,source,{...opts,normalizeMerchant:officialMerchantUrl,activation:PUBLIC_SOURCE_CUTOFF,now:Date.now()});
}
async function relayCandidates(env,destination,now,limit,refresh=false){
 const db=env.DLO_SHARED_DB,day=new Date(now).toISOString().slice(0,10);
 // Join only current, not held, independently verified destination proofs. No
 // stale head-of-line offer can block later valid candidates.
 const r=await db.prepare("SELECT s.*,j.destination FROM dlo_lane_jobs j JOIN dlo_source_offers s ON s.offer_id=j.offer_id JOIN dlo_relay_proofs p ON p.destination=j.destination AND p.offer_id=s.offer_id AND p.campaign_id=s.campaign_id AND p.merchant_key=s.merchant_key AND p.updated_ms=s.updated_ms AND p.checked_ms=s.checked_ms WHERE j.destination=? AND j.state='"+(refresh?"published":"queued")+"' AND j.next_attempt_ms<=? AND s.valid_from<=? AND s.valid_until>=? AND p.expires_ms>? AND NOT EXISTS(SELECT 1 FROM dlo_relay_holds h WHERE h.destination=p.destination AND h.offer_id=p.offer_id AND h.campaign_id=p.campaign_id AND h.merchant_key=p.merchant_key AND h.updated_ms=p.updated_ms AND h.checked_ms>=p.checked_ms) "+(refresh?"":"AND NOT EXISTS(SELECT 1 FROM dlo_lane_jobs d WHERE d.destination=j.destination AND d.merchant_key=j.merchant_key AND d.state IN ('reserved','published','uncertain'))")+" ORDER BY j.next_attempt_ms,s.offer_id LIMIT ?").bind(destination,now,day,day,now,limit).all();
 if(r?.success!==true||!Array.isArray(r.results)||r.results.length>limit)return [];
 return r.results.flatMap(row=>{try{return [{...row,metadata:JSON.parse(row.metadata_json)}];}catch{return [];}});
}
async function runRelayWebsite(env,now){
 const destination="website",db=env.DLO_SHARED_DB,result={destination,status:"publisher_hold"};
 if(!env.DEALS_KV||!sourceRelayOptions(env).deliveryPolicy(destination)||!await sharedSource.destinationReady(db,destination,now))return result;
 const sources=await relayCandidates(env,destination,now,3);
 const stored=await kvList(env,"deals_list");
 const refresh=(await relayCandidates(env,destination,now,3,true)).filter(x=>stored.some(d=>d?.id==="cue-"+x.offer_id&&d.merchant_url===x.merchant_url&&Number.isSafeInteger(d.source_relay_expires_ms)&&Date.parse(d.source_offer_checked_at)<x.checked_ms));
 for(const source of [...sources,...refresh]){
  const evidence=await loadCurrentRelay(env,destination,source);if(!evidence)continue;
  const m=source.metadata,ageMode=sharedSource.sourceAgeMode(source,Date.now(),env.ENABLE_VALID_ONGOING_OFFERS==="1",PUBLIC_SOURCE_CUTOFF),marketProof=sharedSource.resolveOfferMarket(evidence.campaign,m);
  if(!ageMode||!marketProof)continue;
  const commission=await commissionPolicy.reviewedPositiveCommission({campaign:evidence.campaign,offer:evidence.offer,destination,reviews:commissionPolicy.commissionReviews(env.DLO_COMMISSION_REVIEWS_JSON),now:Date.now()});if(!commission)continue;
  const owned={id:String(evidence.channel_id),site:canonicalSite(env),channel:evidence.channel};
  const gate=await readChannelGate(env);
  // Never resurrect old evidence through a local revocation or cutoff.
  if(gate?.invalid||gate?.blocked&&source.checked_ms<=gate.invalid_before||gate&&!proofAfterGate(source.checked_ms,gate,env)&&!gate.blocked)continue;
  if(gate?.blocked)await updateChannelGate(env,owned.id,owned.site,true);
  const raw={...marketProof,source_market_verified:true,source_offer_kind:m.kind,source_offer_category:m.category,source_offer_verified_mode:ageMode,source_offer_checked_at:new Date(source.checked_ms).toISOString(),source_offer_updated_at:evidence.offer.updated_at,source_relay_expires_ms:evidence.expires_ms,id:"cue-"+source.offer_id,offer_type:m.kind==="coupon"?"coupon":"deal",coupon_code:m.coupon_code,title:m.title,description:m.description,terms:m.terms,store:m.store,image_url:m.image_url,merchant_url:source.merchant_url,campaign_id:source.campaign_id,discount_price:m.discount_price,original_price:m.original_price,percent_off:m.percent_off,start_date:source.valid_from,end_date:source.valid_until,created_at:evidence.offer.created_at,automatic:true};
  const proof={destination,source,channel:evidence.channel,campaign:evidence.campaign,conversion:evidence.conversion,normalizeMerchant:officialMerchantUrl,permits:sharedSourcePolicy,deliveryPolicy:sourceRelayOptions(env).deliveryPolicy,allowOngoing:env.ENABLE_VALID_ONGOING_OFFERS==="1",activation:PUBLIC_SOURCE_CUTOFF,requireRelay:true};
  const renewing=refresh.includes(source);
  if(renewing){
   try{
    const fresh=await loadCurrentRelay(env,destination,source);
    if(!fresh||fresh.affiliate_url!==evidence.affiliate_url)continue;
    const affiliate={url:evidence.affiliate_url,campaign_id:String(source.campaign_id),campaign_access:evidence.campaign.access_status,commission_proof:commission};
    const saved=await publish(env,raw,new Map([[String(source.campaign_id),evidence.campaign]]),owned,false,affiliate,true);
    if(saved.ok&&saved.deal?.public_offer_verified===true)return {...result,status:"refreshed"};
   }catch{return {...result,status:"storage_or_policy_hold"};}
   continue;
  }
  const reservation=await sharedSource.reserveLane(db,proof);if(!reservation)continue;
  let receipt="";
  try{
   const fresh=await loadCurrentRelay(env,destination,source);
   if(fresh&&fresh.affiliate_url===evidence.affiliate_url){
    const affiliate={url:evidence.affiliate_url,campaign_id:String(source.campaign_id),campaign_access:evidence.campaign.access_status,commission_proof:commission};
    const saved=await publish(env,raw,new Map([[String(source.campaign_id),evidence.campaign]]),owned,false,affiliate);
    if(saved.ok===true&&saved.deal?.public_offer_verified===true)receipt=raw.id;
   }
  }catch{}
  const finalized=await sharedSource.finalizeLane(db,{destination,offer_id:source.offer_id,reservation,providerReceipt:receipt});
  return {...result,status:receipt&&finalized?"published":"uncertain"};
 }
 return {...result,status:"no_current_proof"};
}
async function runRelayFacebook(env,now){
 const destination="facebook",db=env.DLO_SHARED_DB,cfg=facebookConfig(env),slot=facebookReceipts.facebookSlot(now);
 if(!cfg?.enabled||!slot||!sourceRelayOptions(env).deliveryPolicy(destination)||!await sharedSource.destinationReady(db,destination,now))return {destination,status:"publisher_hold"};
 const sources=await relayCandidates(env,destination,now,FB_SLOT_RANK_LIMIT),prepared=[],contexts=new Map();
 for(const source of sources){
  if(facebookReceipts.facebookSlot(Date.now())!==slot)break;
  const candidate=facebookCandidateFromSource(source);if(!candidate)continue;
  const loader=()=>loadCurrentRelay(env,destination,source);
  const validate=async official=>sameFacebookSource(await sharedSource.normalizeOffer(official,{...normalizationOptions(env),now:Date.now(),sourceDestination:destination}),source);
  const checked=await facebookPublisher.preflightFacebookCandidate(candidate,cfg,fetch,Date.now(),validate,loader);
  if(checked.status!=="eligible"||checked.merchantDigest!==source.merchant_key)continue;
  prepared.push({...source,proof:{destination,market:checked.market,offer_id:source.offer_id,campaign_id:source.campaign_id,merchant_key:source.merchant_key,updated_ms:source.updated_ms,checked_ms:source.checked_ms,source_verified:true,market_verified:true,facebook_verified:true,affiliate_verified:true,commission_positive_verified:true,dedup_clear:true},...(checked.customerValue?{customer_value:checked.customerValue}:{})});
  contexts.set(source.offer_id,{source,candidate,validate,loader});
 }
 const ranked=facebookRanking.rankFacebookCandidates(prepared,{now:Date.now(),limit:1}),ctx=contexts.get(ranked.ranked?.[0]?.offer_id);
 if(!ctx||facebookReceipts.facebookSlot(Date.now())!==slot)return {destination,status:"no_current_proof"};
 const store=facebookReceipts.createFacebookReceiptStore(db,Date.now,{source:ctx.source});
 const result=await facebookPublisher.runFacebookPublisher(ctx.candidate,cfg,store,fetch,Date.now(),ctx.validate,ctx.loader);
 if(["published","uncertain"].includes(result.status)){
  const receipt=result.status==="published"&&typeof result.postId==="string"?result.postId:null;
  const saved=await db.prepare("UPDATE dlo_lane_jobs SET state=?,receipt_id=?,reason=? WHERE destination='facebook' AND offer_id=? AND state='queued'").bind(receipt?"published":"uncertain",receipt,receipt?"":"delivery_uncertain",ctx.source.offer_id).run();
  if(saved?.success!==true||saved.meta?.changes!==1)return {destination,status:"uncertain"};
 }
 return {destination,status:result.status,ranking_candidates:ranked.eligible_count};
}
async function runRelayTick(env,now){
 if(!sourceRelayEnabled(env))return {source:"configuration_required",lanes:[]};
 const lanes=[];
 for(const destination of ["website","facebook"]){try{lanes.push(await (destination==="website"?runRelayWebsite(env,now):runRelayFacebook(env,now)));}catch{lanes.push({destination,status:"storage_or_policy_hold"});}}
 return {source:"signed_relay_only",lanes:[...lanes,{destination:"telegram",status:"github_primary_only"}]};
}
async function sharedBackoff(env,budget,destination,fallback="transient_error"){
 const db=env.DLO_SHARED_DB;
 if(budget.providerRateLimited||budget.authDenied){await sharedSource.backoffLane(db,"cuelinks",budget.authDenied?"auth_denied":"rate_limited",budget.authDenied?86400000:300000);return "provider_paused";}
 if(budget.rateLimited){await sharedSource.backoffLane(db,destination,"rate_limited",300000);return "lane_paused";}
 return fallback;
}
async function runSharedDestination(env,destination,now=Date.now(),providerState={paused:false}){
 const db=env.DLO_SHARED_DB,result={destination,status:"publisher_hold"};
 if(!sharedAvailable(env))return {...result,status:"configuration_required"};
 if(providerState.paused)return {...result,status:"provider_backoff"};
 if(destination==="facebook")return runSharedFacebook(env,now);
 if(destination==="telegram"&&(!telegramPublisherReady(env)||!env.BOT_TOKEN||String(env.CUELINKS_TELEGRAM_CHANNEL_ID)!==String(sharedSource.TARGETS.telegram.cid)))return result;
 if(destination==="website"&&(!env.DEALS_KV||configuredChannel(env)!==String(sharedSource.TARGETS.website.cid)||canonicalSite(env)!=="https://demo-shop.pages.dev"))return {...result,status:"configuration_required"};
 if(!await sharedSource.destinationReady(db,destination,now))return {...result,status:"backoff"};
 const budget={rateLimited:false,providerRateLimited:false,authDenied:false,providerState};
 const owned=destination==="website"?await checkOwnedWebsiteChannel(env,budget):await checkOwnedTelegramChannel(env,budget);
 if(!owned||!sharedSource.exactOwnedChannel(owned.channel,destination)){
  const status=await sharedBackoff(env,budget,destination,"channel_unverified");
  if(status==="channel_unverified")await sharedSource.backoffLane(db,destination,"channel_unverified",3600000,now);
  return {...result,status};
 }
 let source=await sharedSource.laneReady(db,destination,now,env.ENABLE_VALID_ONGOING_OFFERS==="1");
 if(!source)return {...result,status:"no_candidate"};
 const defer=async(reason="campaign_unverified",wait=3600000)=>{await sharedSource.deferLaneOffer(db,destination,source.offer_id,reason,wait);return {...result,status:reason};};
 const activation=destination==="telegram"?telegramActivationTime(env,now):null;
 const allowOngoing=env.ENABLE_VALID_ONGOING_OFFERS==="1",ageMode=sharedSource.sourceAgeMode(source,now,allowOngoing,destination==="telegram"?activation:PUBLIC_SOURCE_CUTOFF);
 if(!ageMode||destination==="telegram"&&(activation===null||!telegramSourceAllowed(env,source.campaign_id)))return defer("publisher_hold");
 // Official per-destination detail endpoint; never copy the discovery affiliate wrapper.
 const detail=await api(env,"/offers/"+encodeURIComponent(source.offer_id)+"?channel_id="+encodeURIComponent(owned.id),{},budget);
 if(!detail){const status=await sharedBackoff(env,budget,destination);return status==="transient_error"?defer("transient_error",300000):{...result,status};}
 const checked=await sharedSource.normalizeOffer(detail,{...normalizationOptions(env),now:Date.now(),sourceDestination:destination});
 if(!checked||checked.offer_id!==source.offer_id||checked.campaign_id!==source.campaign_id||checked.merchant_url!==source.merchant_url||checked.merchant_key!==source.merchant_key||checked.created_ms!==source.created_ms)return defer("transient_error",300000);
 if(checked.updated_ms!==source.updated_ms||checked.valid_from!==source.valid_from||checked.valid_until!==source.valid_until||JSON.stringify(checked.metadata)!==JSON.stringify(source.metadata)){await sharedSource.ingestSource(db,[checked]);return defer("transient_error",300000);}
 if(checked.checked_ms>source.checked_ms){await sharedSource.ingestSource(db,[checked]);source={...source,...checked};}
 const cache=new Map(),campaignDetails=await campaign(env,source.campaign_id,cache,budget),m=source.metadata;
 if(!campaignDetails){const status=await sharedBackoff(env,budget,destination);return status==="transient_error"?defer("transient_error",300000):{...result,status};}
 if(!sharedSourcePolicy(campaignDetails,destination,source.merchant_url,m))return defer();
 const commissionProof=await commissionPolicy.reviewedPositiveCommission({campaign:campaignDetails,offer:detail,destination,reviews:commissionPolicy.commissionReviews(env.DLO_COMMISSION_REVIEWS_JSON),now:Date.now()});
 if(!commissionProof)return defer("commission_unverified");
 let credential="not_checked";
 if(destination==="telegram"){
  credential=await verifyTelegramCredential(env,owned.handle,budget);
  if(credential!=="verified"){const status=await sharedBackoff(env,budget,destination,"publisher_hold");if(status==="publisher_hold")await sharedSource.backoffLane(db,destination,"publisher_hold",3600000);return {...result,status,telegram_credential:credential};}
 }
 const affiliate=await convert(env,source.merchant_url,destination,cache,source.campaign_id,owned,true,m.store,m.category,budget);
 if(!affiliate){const status=await sharedBackoff(env,budget,destination);return status==="transient_error"?defer("campaign_unverified",3600000):{...result,status};}
 affiliate.commission_proof=commissionProof;
 const marketProof=sharedSource.resolveOfferMarket(campaignDetails,m);
 if(!marketProof)return defer();
 const raw={...marketProof,commission_proof:commissionProof,source_market_verified:true,source_offer_kind:m.kind,source_offer_category:m.category,source_offer_verified_mode:ageMode,source_offer_checked_at:new Date().toISOString(),source_offer_updated_at:detail.updated_at,id:"cue-"+source.offer_id,offer_type:m.kind==="coupon"?"coupon":"deal",coupon_code:m.coupon_code,title:m.title,description:m.description,terms:m.terms,store:m.store,image_url:m.image_url,merchant_url:source.merchant_url,campaign_id:source.campaign_id,discount_price:m.discount_price,original_price:m.original_price,percent_off:m.percent_off,start_date:source.valid_from,end_date:source.valid_until,created_at:detail.created_at,automatic:true};
 // Existing website image fallback is a bounded direct merchant request, not a tracking click.
 if(destination==="website"&&m.kind==="product"&&!raw.image_url)raw.image_url=await productImage(raw.merchant_url,env);
 if(destination==="website"&&m.kind==="product"&&!raw.image_url)return defer("campaign_unverified");
 const policy=(d,x)=>d==="website"||d==="telegram"&&credential==="verified"&&telegramPublisherReady(env)&&telegramActivationTime(env)!==null&&!!sharedSource.sourceAgeMode(x,Date.now(),allowOngoing,telegramActivationTime(env))&&telegramSourceAllowed(env,x.campaign_id);
 const proof={destination,source,channel:owned.channel,campaign:campaignDetails,conversion:affiliate.proof,normalizeMerchant:officialMerchantUrl,permits:sharedSourcePolicy,deliveryPolicy:policy,allowOngoing,activation:destination==="telegram"?activation:PUBLIC_SOURCE_CUTOFF};
 const reservation=await sharedSource.reserveLane(db,proof);
 if(!reservation)return {...result,status:"reservation_held"};
 let receipt="",status="uncertain";
 try{
  if(destination==="website"){
   const saved=await publish(env,raw,cache,owned,false,affiliate);
   if(saved.ok===true&&saved.deal?.public_offer_verified===true){receipt=raw.id;status="published";}
  }else{
   const oldReceipt=await reserveTelegramDelivery(env,owned,raw,raw.merchant_url);
   if(oldReceipt==="reserved"){
    const price=priceFields(raw);if(m.kind!=="product")price.price="";
    const delivered=await telegram(env,{...raw,...price},affiliate.url,owned,credential,true);
    if(typeof delivered==="object"&&delivered!==null&&delivered.status==="sent"&&delivered.receipt_id){receipt=delivered.receipt_id;status="published";}
   }else status=oldReceipt==="duplicate"?"existing_receipt_held":"receipt_unavailable";
  }
 }catch{}
 await sharedSource.finalizeLane(db,{destination,offer_id:source.offer_id,reservation,providerReceipt:receipt});
 return {...result,status,...(destination==="telegram"?{telegram_credential:credential}:{})};
}
async function runSharedTick(env,now=Date.now()){
 if(!sharedAvailable(env))return {source:"configuration_required",lanes:[]};
 if(env.DLO_SAFE_ROLLBACK==="1")return {source:"rollback_hold",lanes:[]};
 if(relayConsumerMode(env))return runRelayTick(env,now);
 let sourceStatus="backoff",sourceHttpStatus=null,sourceChannelProof=null,sourceDestination=null,sourceChecks=[],sourceScanned=0,sourceNormalized=0,discoveryMarket="",discoveryCampaignCount=0,sourcePage=null,sourceNextPage=null;const providerState={paused:false};
 try{
  if(await sharedSource.sourceReady(env.DLO_SHARED_DB,now)){
   sourcePage=await sharedSource.sourceCursor(env.DLO_SHARED_DB);
   const selected=await sharedSource.collectOfficialSource({key:env.CUELINKS_API_KEY,now,...normalizationOptions(env),sourceDestinations:configuredSourceDestinations(env),page:sourcePage});
   sourceStatus=selected.status;sourceHttpStatus=selected.http_status;sourceChannelProof=selected.channel_proof;sourceDestination=selected.source_destination;sourceChecks=selected.source_checks;sourceScanned=selected.scanned;sourceNormalized=selected.offers.length;discoveryMarket=selected.discovery_market;discoveryCampaignCount=selected.discovery_campaign_count;
   if(selected.status==="ok"){await sharedSource.ingestSource(env.DLO_SHARED_DB,selected.offers);sourceNextPage=selected.next_page;await sharedSource.advanceSourceCursor(env.DLO_SHARED_DB,sourcePage,sourceNextPage);}
   else{
    const provider=selected.status==="rate_limited"||selected.status==="auth_denied";if(provider)providerState.paused=true;
    await sharedSource.backoffLane(env.DLO_SHARED_DB,provider?"cuelinks":"source",["rate_limited","auth_denied"].includes(selected.status)?selected.status:"source_unavailable",selected.pause_ms||300000,now);
    if(provider&&env.DEALS_KV&&configuredChannel(env)&&canonicalSite(env))await updateChannelGate(env,configuredChannel(env),canonicalSite(env),false);
   }
  }
 }catch{if(!providerState.paused)sourceStatus="storage_unavailable";}
 // Each lane has an independent exception boundary. Sequential bounded execution
 // keeps provider rate-limit backoff effective before another lane does API work.
 const lanes=[];
 for(const destination of ["website","telegram","facebook"]){
  try{lanes.push(await runSharedDestination(env,destination,now,providerState));}catch{lanes.push({destination,status:"internal_error"});}
 }
 let telegramCredential="not_checked";
 const telegramLane=lanes.find(x=>x.destination==="telegram");
 if(telegramLane?.telegram_credential)telegramCredential=telegramLane.telegram_credential;
 else if(env.ENABLE_TELEGRAM_ELIGIBILITY_DIAGNOSTIC==="1"){
  try{telegramCredential=await verifyTelegramCredential(env,telegramHandle(env),{rateLimited:false});}catch{telegramCredential="unavailable";}
 }
 return {source:sourceStatus,source_http_status:sourceHttpStatus,source_channel_proof:sourceChannelProof,source_destination:sourceDestination,source_checks:sourceChecks,source_scanned:sourceScanned,source_normalized:sourceNormalized,source_page:sourcePage,source_next_page:sourceNextPage,discovery_market:discoveryMarket,discovery_campaign_count:discoveryCampaignCount,lanes,telegram_credential:telegramCredential,
  telegram_config:{cid_match:String(env.CUELINKS_TELEGRAM_CHANNEL_ID||"")===String(sharedSource.TARGETS.telegram.cid),handle_match:telegramHandle(env).toLowerCase()===("@"+new URL(sharedSource.TARGETS.telegram.source).pathname.replace(/^\/|\/$/g,"")).toLowerCase(),publisher_ready:telegramPublisherReady(env)}};
}

export default {
 async scheduled(event,env,ctx){ctx.waitUntil((async()=>{
   if(env.DLO_SAFE_ROLLBACK==="1")return;
   if(sharedEnabled(env)){const report=await runSharedTick(env).catch(()=>({source:"internal_error",lanes:[]}));console.log("Shared deal lanes",JSON.stringify(report));return;}
   await runOffers(env).catch(()=>({ok:false,error:"internal_error"}));
    if(telegramPublisherReady(env)){
      const delivery=await runTelegramOffers(env).catch(()=>({status:"internal_error",fetched:0,fresh:0,media_candidates:0,conversion_verified:0,duplicates:0}));
      console.log("Telegram delivery lane",JSON.stringify(delivery));
    }else if(env.ENABLE_TELEGRAM_ELIGIBILITY_DIAGNOSTIC==="1"){
      const diagnostic=await telegramEligibilityDiagnostic(env).catch(()=>({status:"unavailable",fetched:0,fresh:0,media_candidates:0,conversion_verified:0}));
      console.log("Telegram eligibility diagnostic",JSON.stringify(diagnostic));
    }
   if(env.ENABLE_LEGACY_RECONCILIATION!=="1")return;
   const r=await scheduledReconciliation(env).catch(()=>({ok:false,status:"internal_error",checked:0,verified:0}));
   if(r.status!=="waiting")console.log("Legacy reconciliation",JSON.stringify({status:r.status,checked:r.checked,verified:r.verified}));
 })());},
 async fetch(req,env){
   const u=new URL(req.url),path=u.pathname,method=req.method;
   const pub=["/","/index.html","/deals.json","/rss.xml","/feed.xml","/robots.txt","/sitemap.xml"];
   const admin=["/admin","/admin.html","/admin/login","/admin/logout","/admin/publish","/admin/run","/admin/reconcile","/publish","/run-cuelinks-now"];
   try{
    if(path==="/internal/dlo/source"){
      if(!sourceRelayEnabled(env))return json({error:"not_found"},404,noindex);
      const outcome=await sourceRelay.handleSourceRelay(req,sourceRelayOptions(env));
      const h=new Headers(outcome.headers);h.set("X-Robots-Tag","noindex, nofollow");h.set("Referrer-Policy","no-referrer");
      return new Response(outcome.body,{status:outcome.status,headers:h});
    }
    if(pub.includes(path)){
      if(method==="OPTIONS")return new Response(null,{status:204,headers:{...headers,...publicHeaders}});
      if(method!=="GET"&&method!=="HEAD")return json({error:"method_not_allowed"},405);
      const site=siteUrl(env,req),oldHost=site!==u.origin;let res;
       if((path==="/"||path==="/index.html")&&[u.searchParams.get("deal"),u.searchParams.get("id")].some(id=>ARCHIVED_OFFER_IDS.has(id)))return json({error:"not_found"},404,{"X-Robots-Tag":"noindex, nofollow"});
      if(oldHost&&(path==="/"||path==="/index.html"))return new Response(null,{status:301,headers:{...headers,Location:migrationTarget(site,u.searchParams)}});
      const feedHeaders={...publicHeaders,...(oldHost?{"X-Robots-Tag":"noindex, follow"}:{})};
      if(path==="/deals.json")res=json(await publicDeals(env),200,feedHeaders);
      else if(path==="/rss.xml"||path==="/feed.xml")res=new Response(renderRSS(await publicDeals(env),site),{headers:{...headers,...feedHeaders,"Content-Type":"application/rss+xml; charset=utf-8"}});
      else if(path==="/robots.txt")res=new Response("User-agent: *\nDisallow: /admin\nDisallow: /publish\nDisallow: /run-cuelinks-now\nSitemap: "+site+"/sitemap.xml\n",{headers:{...headers,"Content-Type":"text/plain"}});
      else if(path==="/sitemap.xml")res=new Response('<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>'+esc(site+'/')+'</loc></url></urlset>',{headers:{...headers,"Content-Type":"application/xml"}});
      else res=html(renderHome(await publicDeals(env),site,u.searchParams.get("deal")));
      return method==="HEAD"?new Response(null,{status:res.status,headers:res.headers}):res;
    }
    if(!admin.includes(path))return json({error:"not_found"},404);
    if(!configured(env))return json({error:"admin_unavailable"},503,noindex);
    if(path==="/admin/login"){
      if(method==="GET")return html(loginHtml,200,noindex);
      if(method!=="POST"||!sameOrigin(req)||!(req.headers.get("Content-Type")||"").startsWith("application/x-www-form-urlencoded"))return json({error:"forbidden"},403,noindex);
      if(!(await allowLogin(req,env)))return json({error:"too_many_attempts"},429,{...noindex,"Retry-After":"60"});
      const body=await boundedBody(req,4096);const pw=new URLSearchParams(body).get("password")||"";
      if(!timingEq(pw,env.ADMIN_SECRET))return html(loginHtml,401,noindex);
      const exp=Math.floor(Date.now()/1000)+3600,nonce=b64(crypto.getRandomValues(new Uint8Array(18))),value=exp+"."+nonce+"."+await sign(env.ADMIN_SECRET,exp+"."+nonce);
      return new Response(null,{status:303,headers:{...headers,...noindex,Location:"/admin","Set-Cookie":"dlo_admin="+value+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=3600"}});
    }
    if(!(await authenticated(req,env))){
      if(method==="GET"&&["/admin","/admin.html"].includes(path))return new Response(null,{status:303,headers:{...headers,...noindex,Location:"/admin/login"}});
      return json({error:"unauthorized"},401,noindex);
    }
    if(["/admin","/admin.html"].includes(path)&&method==="GET")return html(adminDashboard(await effectiveRecords(env),await kvList(env,"posted_ids"),env),200,noindex);
    if(method!=="POST")return json({error:"method_not_allowed"},405,noindex);
    const auth=req.headers.get("Authorization")||"";
    if((req.headers.has("Origin")&&!sameOrigin(req))||(!auth.startsWith("Bearer ")&&!sameOrigin(req)))return json({error:"forbidden"},403,noindex);
    const form=path.startsWith("/admin/");
    if((form&&!(req.headers.get("Content-Type")||"").startsWith("application/x-www-form-urlencoded"))||(!form&&path==="/publish"&&!(req.headers.get("Content-Type")||"").startsWith("application/json")))return json({error:"unsupported_media_type"},415,noindex);
    if(path==="/admin/logout")return new Response(null,{status:303,headers:{...headers,...noindex,Location:"/admin/login","Set-Cookie":"dlo_admin=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0"}});
    if(path==="/publish"||path==="/admin/publish")return manual(req,env,form);
    if(path==="/admin/reconcile")return reconcileRequest(req,env);
    if(path==="/admin/run"||path==="/run-cuelinks-now")return json(sharedEnabled(env)?await runSharedDestination(env,"website"):await runOffers(env));
    return json({error:"not_found"},404);
   }catch{return json({ok:false,error:"internal_error"},500);}
 }
};
export {safeUrl,trackingUrl,merchantUrl,offerMerchant,detectCategory,priceFields,permits,publicDeal,safeJson,runOffers,runTelegramOffers,telegramEligibilityDiagnostic,effectiveRecords,runSharedTick,runSharedDestination};
