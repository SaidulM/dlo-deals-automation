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
export {sourceAgeMode,resolveOfferMarket,officialOfferGeo,campaignDomainMatches,TARGETS,normalizeOffer,exactOwnedChannel,channelProof,collectOfficialSource,ingestSource,sourceCursor,advanceSourceCursor,sourceReady,destinationReady,laneReady,proofForDestination,reserveLane,finalizeLane,deferLaneOffer,backoffLane};
