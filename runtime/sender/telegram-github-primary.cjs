"use strict";
// Dormant GitHub primary Telegram sender. All runtime gates mandatory.
// No Facebook, website, manual/direct deals, fallback URLs or native-bot changes.
const {preflight}=require("./telegram-primary-preflight.cjs");
const {telegramTermSignals}=require("./cuelinks-readonly.cjs");
const {positiveApplicable,positiveCuelinksCommission,automaticTerms}=require("./cuelinks-primary-policy.cjs");
const {createHash,randomUUID}=require("node:crypto");
const CID=900101,CHAT="-1009001000001",SITE="https://t.me/DemoDealsChannel",API="https://developers.cuelinks.com/pub_api/v3",REPO="demo-owner/demo-automation",STATE_REPO="demo-owner/demo-state",STATE_BRANCH="dlo-telegram-receipts",STATE_FILE="receipt-state.json",DAY=86400000,SLOT=1800000,CUTOFF=Date.parse("2027-01-01T00:00:00Z");
const ARCHIVE=new Set([990001,990002,990003,990004,990005,990006,990007,990008,990009,990010,990011,990012,990013,990014]);
const id=x=>Number.isSafeInteger(x)&&x>0,hash=x=>createHash("sha256").update(x).digest("hex"),isHash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x),epochOK=x=>typeof x==="string"&&/^[a-f0-9]{32}$/.test(x),norm=x=>String(x||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const stamp=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(x)?Date.parse(x):NaN;
const exactDay=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const hostIs=(h,d)=>h===d||h.endsWith("."+d);
function safeUrl(raw){try{if(typeof raw!=="string"||raw.length>3000||/[\x00-\x20\x7f\\]/.test(raw))return null;const u=new URL(raw);return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&/^[a-z0-9.-]+\.[a-z]{2,}$/.test(u.hostname)&&!u.hostname.endsWith(".")?u:null;}catch{return null;}}
function merchant(raw){const u=safeUrl(raw);return u&&!["clnk.in","linksredirect.com","cuelinks.com"].some(d=>hostIs(u.hostname,d))&&!/\.(?:local|internal|localhost|test|invalid|example|onion|home|lan)$/.test(u.hostname)?u.href:null;}
function linked(raw,env){const u=safeUrl(raw);if(!u||!["clnk.in","linksredirect.com"].some(d=>hostIs(u.hostname,d))||u.searchParams.getAll("cid").length!==1||u.searchParams.get("cid")!==String(CID)||u.searchParams.getAll("url").length!==1)return null;return merchant(u.searchParams.get("url"),env);}
function merchantKey(raw){const u=new URL(raw);u.hash="";for(const k of [...u.searchParams.keys()])if(/^(?:utm_(?:source|medium|campaign|content|term)|fbclid|gclid)$/i.test(k))u.searchParams.delete(k);u.searchParams.sort();return hash(JSON.stringify(u.href));}
function clean(raw,max){if(typeof raw!=="string")return "";return raw.replace(/<[^>]*>/g," ").replace(/(?:[a-z][a-z0-9+.-]*:\/\/|mailto:|www\.)[^\s]+/gi," ").replace(/(?:[\p{L}\p{N}_@+.-]+\.)+[\p{L}]{2,}(?:[^\s]*)?/gu," ").replace(/\B@[A-Za-z0-9_]{3,}/g," ").replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim().slice(0,max);}
function region(c,o){
 if(!Array.isArray(c?.countries)||!c.countries.length||c.countries.some(x=>typeof x?.iso!=="string"||!/^[A-Z]{2}$/.test(x.iso)))return null;
 const countries=[...new Set(c.countries.map(x=>x.iso))],e=[o.country_iso,o.country?.iso].filter(x=>x!=null&&x!=="");
 if(e.length&&!e.every(x=>typeof x==="string"&&x===e[0]&&/^[A-Z]{2}$/.test(x)))return null;
 const market=e.length?e[0]:countries.length===1?countries[0]:"";
 if(!["IN","US"].includes(market)||!countries.includes(market))return null;
 const curr=[o.currency,o.currency_code].filter(x=>x!=null&&x!=="");
 return {market,currency:curr.length&&curr.every(x=>x===(market==="IN"?"INR":"USD"))?curr[0]:""};
}
function restricted(m,c,o){const h=new URL(m).hostname,n=norm([c.name,c.campaign_name,o.campaign_name].join(" "));for(const brand of ["amazon","flipkart","myntra","ajio","meesho"]){const domains=brand==="amazon"?["amazon.in","amazon.com","amazon.co.uk","amazon.ca","amazon.de","amazon.ae","amazon.sg","amazon.com.au","amazon.fr","amazon.it","amazon.es","amazon.co.jp","amazon.com.br","amazon.com.mx"]:[brand+".in",brand+".com"];if(domains.some(d=>hostIs(h,d))||new RegExp("\\b"+brand+"\\b").test(n))return brand;}return "";}
function permitted(c,o,m){
 if(!c||c.id!==o.campaign_id||!["approved","open"].includes(c.access_status)||c.deeplink_allowed!==true||c.social_media_publishers_allowed!==true||!positiveApplicable(c,o)||!region(c,o))return false;
 const domain=safeUrl(String(c.domain||"").includes("://")?c.domain:"https://"+String(c.domain||""));if(!domain||!hostIs(new URL(m).hostname,domain.hostname.replace(/^www\./,"")))return false;
 const family=restricted(m,c,o);if(["myntra","ajio","meesho"].includes(family)||family&&c.access_status!=="approved")return false;
 const lists=[c.media?.allowed,c.media?.disallowed,c.platforms?.allowed,c.platforms?.disallowed];if(lists.some(x=>!Array.isArray(x)||!x.every(v=>typeof v==="string")))return false;
 const [a,d,p,pd]=lists.map(x=>x.map(norm)),kind=o.offer_type==="coupon"?"coupon":"deal",format=kind==="coupon"?["coupon","coupons"]:["deal","deals"],social=["telegram","social media","social networking"],web=["web","mobile web","desktop web"];
 if(!a.some(x=>social.includes(x))||!a.some(x=>format.includes(x))||d.some(x=>[...social,...format,"api traffic","all","all media"].includes(x))||!p.some(x=>web.includes(x))||pd.some(x=>[...web,"all"].includes(x)))return false;
 if(typeof c.important_info_html!=="string"||!c.important_info_html.trim())return false;
 const term=telegramTermSignals(c.important_info_html),plain=c.important_info_html.replace(/<[^>]*>/g," ").toLowerCase();
 if(!["positive","not_mentioned"].includes(term)||/(?:api\s+traffic|api\s+promotion)[^.;\n]{0,80}\b(?:forbidden|prohibited|not allowed|disallowed|restricted)\b|\b(?:forbidden|prohibited|not allowed|disallowed|restricted)[^.;\n]{0,80}(?:api\s+traffic|api\s+promotion)/i.test(plain))return false;
 return true;
}

// Use official structured physical category and actual item evidence rather than
// prewritten product names. Ambiguous storewide/basket promotions are not item deals.
function physicalProduct(o){
 const rows=o.categories;
 if(!Array.isArray(rows)||!rows.length||rows.length>24||rows.some(x=>!id(x?.id)||typeof x.name!=="string"||!x.name.trim()))return false;
 const names=rows.map(x=>norm(x.name));
 const physical=/\b(?:beauty|cosmetics?|skin care|skincare|grooming|personal care|jewell?ery|electronics?|devices?|computers?|mobile phones?|home|living|decor|furniture|kitchen|fashion|clothing|apparel|accessories|footwear|shoes?|sports|fitness|health|nutrition|shopping)\b/i;
 if(!names.some(x=>physical.test(x))&&!names.some(x=>x!=="shopping"&&x!=="other"&&x!=="deals"))return false;
 const title=clean(o.title,250),plain=norm(title);
 if(!plain||plain===norm(o.campaign_name)||names.includes(plain)||/\b(?:sitewide|storewide|all orders|any order|first order|entire (?:range|collection|store)|all products|gift card|cashback|software|subscription|services?)\b/i.test(title))return false;
 const m=linked(o.tracking_url);if(!m)return false;
 const u=new URL(m),segments=u.pathname.split("/").filter(Boolean).map(x=>{try{return decodeURIComponent(x).toLowerCase();}catch{return "";}});
 if(!segments.length||segments.some(x=>/^(?:collections?|categories?|sale|offers?|deals?|coupons?|discounts?|search|cart|checkout|catalog|brands?)$/.test(x))&&!segments.some(x=>/^(?:products?|items?|p|dp|sku)$/.test(x)))return false;
 const explicitPath=segments.some((x,i)=>/^(?:products?|items?|p|dp|sku)$/.test(x)&&i<segments.length-1)||[...u.searchParams.entries()].some(([k,v])=>/^(?:sku|pid|product_id|productid|item_id|itemid|variant)$/i.test(k)&&/^[A-Za-z0-9_-]{3,80}$/.test(v));
 const words=new Set(plain.split(" ").filter(w=>w.length>=3&&/[a-z]/.test(w)&&!/^(?:the|and|for|with|off|sale|deal|buy|new|free|offer|upto|only|flat|save|discount|extra|limited|online|exclusive|order|shop)$/.test(w)));
 const slug=segments.at(-1),overlap=norm(slug).split(" ").filter(w=>w.length>=3&&words.has(w));
 return words.size>=2&&(explicitPath||overlap.length>=2);
}

function current(o,now){
 if(!o||!id(o.id)||ARCHIVE.has(o.id)||!id(o.campaign_id)||o.status!=="live"||!["coupon","deal"].includes(o.offer_type)||!exactDay(o.start_date)||!exactDay(o.end_date)||o.start_date>o.end_date)return false;
 const today=new Date(now).toISOString().slice(0,10),created=stamp(o.created_at),updated=stamp(o.updated_at);
 if(o.start_date>today||o.end_date<today||!Number.isFinite(created)||!Number.isFinite(updated)||created>updated||updated>now||!clean(o.title,200))return false;
 if(o.offer_type==="coupon"&&!(typeof o.coupon_code==="string"&&/^[A-Za-z0-9](?:[A-Za-z0-9_.+% -]{0,78}[A-Za-z0-9_.+%-])?$/.test(o.coupon_code))||o.offer_type==="deal"&&o.coupon_code)return false;
 const text=clean(o.title,250)+" "+clean(o.description,500)+" "+clean(o.terms,500);
 if(/\b(?:subscription|saas|online course|web hosting|ebook|crypto|loan|insurance|credit card|ai tool|gift card|adult toy|sex toy|porn|casino|gambling|tobacco|cigarette|digital voucher|gift voucher|software|streaming|membership)\b/i.test(text))return false;

 // Official current status, dates, and exact revision are authoritative. An old
 // but still valid offer can qualify; creation/update age never alone disqualifies it.
 return true;
}
function message(o,c,now,activation){const g=region(c,o),title=clean(o.title,200),desc=clean(o.description,250),country=g.market==="IN"?"India":"USA",t=[title,desc].join(" ");const lines=[title,o.offer_type==="coupon"?"Coupon offer":physicalProduct(o)?"Product offer":"Retailer sale / offer","Market: "+country,stamp(o.created_at)>=CUTOFF&&stamp(o.created_at)>activation&&stamp(o.created_at)>=now-DAY?"Newly listed current retailer offer.":"Ongoing verified retailer offer.",desc];const qualify=/\b(?:save|savings|cashback|worth|minimum|min|orders?|spend|purchase|above|over|up to|upto|from|starting|under|off|flat|bogo|free)\b/i;
 const amount=x=>typeof x==="number"&&Number.isFinite(x)&&x>0&&x<=1e7&&/^\d+(?:\.\d{1,2})?$/.test(String(x));
 if(g.currency&&o.offer_type==="deal"&&physicalProduct(o)&&!qualify.test(t+" "+clean(o.terms,400))&&amount(o.discount_price)){const prefix=g.currency==="INR"?"₹":"$";if(amount(o.original_price)&&o.original_price>o.discount_price)lines.push("Original price: "+prefix+o.original_price);lines.push("Offer price: "+prefix+o.discount_price+" (check retailer checkout).");}
 if(o.offer_type==="coupon")lines.push("Coupon: "+o.coupon_code);
 if(clean(o.terms,400))lines.push("Terms: "+clean(o.terms,400));
 lines.push("Valid until "+o.end_date+" (check current price, stock and terms).","Affiliate link: we may earn a commission on eligible purchases.");
 return lines.filter(Boolean).join("\n");
}
function stateValid(s,epoch,now){
 if(!s||Object.keys(s).some(k=>!["version","epoch","activated_ms","snapshot","receipts","blocked_offer_ids","blocked_merchant_keys","scan_page","pending_offers","relay_cursor","relay_recovery_cursor","relay_recovery_turn"].includes(k))||s.version!==1||s.epoch!==epoch||!Number.isSafeInteger(s.activated_ms)||s.activated_ms<CUTOFF||s.activated_ms>now||!s.snapshot||s.snapshot.verified!==true||!["empty","imported"].includes(s.snapshot.kind)||!Number.isSafeInteger(s.snapshot.verified_ms)||s.snapshot.verified_ms<=0||s.snapshot.verified_ms>s.activated_ms||!Array.isArray(s.receipts)||s.receipts.length>8000||!Array.isArray(s.blocked_offer_ids)||!s.blocked_offer_ids.every(id)||!Array.isArray(s.blocked_merchant_keys)||!s.blocked_merchant_keys.every(isHash))return false;
 for(const cursor of [s.relay_cursor,s.relay_recovery_cursor])if(cursor!=null&&(!cursor||Object.keys(cursor).some(k=>!["page","offset","source"].includes(k))||!id(cursor.page)||cursor.page>100000||!Number.isSafeInteger(cursor.offset)||cursor.offset<0||cursor.offset>=100||cursor.source!=null&&!["telegram","website","facebook"].includes(cursor.source)))return false;
 if(s.relay_recovery_turn!=null&&typeof s.relay_recovery_turn!=="boolean")return false;
 if(s.scan_page!=null&&(!id(s.scan_page)||s.scan_page>100000)||s.pending_offers!=null&&(!Array.isArray(s.pending_offers)||s.pending_offers.length>300||s.pending_offers.some(x=>!x||Object.keys(x).some(k=>!["offer_id","campaign_id","valid_until","source_created_ms","source_updated_ms","source_title_hash","transient_attempts"].includes(k))||!id(x.offer_id)||!id(x.campaign_id)||!exactDay(x.valid_until)||!Number.isSafeInteger(x.source_created_ms)||!Number.isSafeInteger(x.source_updated_ms)||x.source_created_ms>x.source_updated_ms||x.source_updated_ms>now||!isHash(x.source_title_hash)||x.transient_attempts!=null&&(!Number.isSafeInteger(x.transient_attempts)||x.transient_attempts<0||x.transient_attempts>1))))return false;
 const seenIds=new Set(),seenKeys=new Set();for(const r of s.receipts){if(!r||Object.keys(r).some(k=>!["offer_id","merchant_key","attempted_ms","attempt_id"].includes(k))||!id(r?.offer_id)||!isHash(r.merchant_key)||!Number.isSafeInteger(r.attempted_ms)||r.attempted_ms>now||seenIds.has(r.offer_id)||seenKeys.has(r.merchant_key))return false;seenIds.add(r.offer_id);seenKeys.add(r.merchant_key);}return true;
}
function already(s,o,key){return ARCHIVE.has(o.id)||s.blocked_offer_ids.includes(o.id)||s.blocked_merchant_keys.includes(key)||s.receipts.some(r=>r.offer_id===o.id||r.merchant_key===key);}
function gates(e){return e.DLO_TELEGRAM_GITHUB_PRIMARY==="1"&&e.DLO_CLOUDFLARE_TELEGRAM_DISARMED==="1"&&e.DLO_TELEGRAM_RECEIPT_SNAPSHOT_VERIFIED==="1"&&e.DLO_GITHUB_MINUTE_BUDGET_VERIFIED==="1"&&e.DLO_NATIVE_SOURCE_SEPARATION_CONFIRMED==="1"&&epochOK(e.DLO_TELEGRAM_OWNERSHIP_EPOCH)&&e.GITHUB_REPOSITORY===REPO&&e.GITHUB_REF==="refs/heads/main"&&e.GITHUB_EVENT_NAME==="schedule"&&!!e.DLO_STATE_TOKEN&&!!e.BOT_TOKEN&&!!e.CUELINKS_API_KEY&&!!e.CHANNEL_ID;}
async function safeJSON(fetcher,url,init,max=2000000){try{const r=await fetcher(url,{...init,redirect:"error",signal:AbortSignal.timeout(5000)});if(!r.ok)return {status:r.status===429?"rate_limited":r.status===401||r.status===403?"auth_denied":r.status===404?"not_found":"unavailable"};if(Number(r.headers.get("content-length"))>max||!r.body)return {status:"unavailable"};const reader=r.body.getReader(),dec=new TextDecoder();let out="",size=0;try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();return {status:"unavailable"};}out+=dec.decode(value,{stream:true});}return {status:"ok",data:JSON.parse(out+dec.decode())};}finally{reader.releaseLock();}}catch{return {status:"unavailable"};}}
function makeGitStore(env,fetcher){
 const api=(path,method="GET",body)=>safeJSON(fetcher,"https://api.github.com/repos/"+STATE_REPO+path,{method,headers:{Authorization:"Bearer "+env.DLO_STATE_TOKEN,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})},3000000);
 const sha=x=>typeof x==="string"&&/^[a-f0-9]{40}$/.test(x);
 return {
 async load(){const repo=await api("");if(repo.status!=="ok"||repo.data?.private!==true||repo.data?.full_name!==STATE_REPO)return null;const r=await api("/git/ref/heads/"+STATE_BRANCH),head=r.data?.object?.sha;if(r.status!=="ok"||!sha(head)||r.data.ref!=="refs/heads/"+STATE_BRANCH)return null;const c=await api("/git/commits/"+head),tree=c.data?.tree?.sha;if(c.status!=="ok"||!sha(tree))return null;const t=await api("/git/trees/"+tree);if(t.status!=="ok"||!Array.isArray(t.data?.tree)||t.data.tree.length!==1)return null;const file=t.data.tree[0];if(file.path!==STATE_FILE||file.type!=="blob"||!sha(file.sha))return null;const b=await api("/git/blobs/"+file.sha);if(b.status!=="ok"||b.data?.encoding!=="base64"||typeof b.data.content!=="string"||b.data.content.length>2000000)return null;try{return {head,tree,state:JSON.parse(Buffer.from(b.data.content,"base64").toString("utf8"))};}catch{return null;}},
 async reserve(snapshot,state){const content=JSON.stringify(state);if(Buffer.byteLength(content)>1200000)return false;const t=await api("/git/trees","POST",{base_tree:snapshot.tree,tree:[{path:STATE_FILE,mode:"100644",type:"blob",content}]}),tree=t.data?.sha;if(t.status!=="ok"||!sha(tree))return false;const c=await api("/git/commits","POST",{message:"Update DLO Telegram receipt and cursor state",tree,parents:[snapshot.head]}),commit=c.data?.sha;if(c.status!=="ok"||!sha(commit))return false;const r=await api("/git/refs/heads/"+STATE_BRANCH,"PATCH",{sha:commit,force:false});return r.status==="ok"&&r.data?.ref==="refs/heads/"+STATE_BRANCH&&r.data?.object?.sha===commit;}
 };
}
function makeCue(env,fetcher,deadline,max=18){
 let count=0,conversions=0,halt=false;
 return {get count(){return count;},get conversions(){return conversions;},get halted(){return halt;},async query(path,params={},body){
  if(halt||count>=max||Date.now()>deadline)return {status:"budget_hold"};
  count++;if(path==="/links/convert")conversions++;
  const q=new URLSearchParams(params),r=await safeJSON(fetcher,API+path+(q.size?"?"+q:""),{method:body?"POST":"GET",headers:{Authorization:"Token "+env.CUELINKS_API_KEY,Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
  if(["rate_limited","auth_denied"].includes(r.status))halt=true;
  return r.status==="ok"?{status:"ok",data:r.data?.data,meta:r.data?.meta}:r;
 }};
}
function pagination(meta,page,count){
 if(meta==null)return count<100?1:page<100000?page+1:0;
 if(typeof meta!=="object"||Array.isArray(meta))return 0;
 const reported=[meta.page,meta.current_page].filter(v=>v!=null);
 if(reported.some(x=>x!==page))return 0;
 if(Object.hasOwn(meta,"next_page")){
  if(meta.next_page===null)return 1;
  return meta.next_page===page+1&&meta.next_page<=100000?meta.next_page:0;
 }
 if(meta.total_pages!=null){if(!Number.isSafeInteger(meta.total_pages)||meta.total_pages<0||meta.total_pages>100000)return 0;return page<meta.total_pages?page+1:1;}
 return count<100?1:page<100000?page+1:0;
}

// Sanitized fixed reason counters only. These helpers explain a hold without
// changing any eligibility decision or exposing provider response fields.
function bump(bucket,reason){bucket[reason]=(bucket[reason]||0)+1;}
function providerReason(prefix,status){return prefix+"_"+({rate_limited:"rate_limited",auth_denied:"auth_denied",not_found:"not_found",budget_hold:"budget",invalid_pagination:"invalid_pagination"}[status]||"unavailable");}
function sourceReason(o,now){
 if(!o||!id(o.id)||!id(o.campaign_id))return "source_identity";
 if(ARCHIVE.has(o.id))return "archived";
 if(o.status!=="live")return "source_not_live";
 if(!["coupon","deal"].includes(o.offer_type))return "source_format";
 const today=new Date(now).toISOString().slice(0,10),created=stamp(o.created_at),updated=stamp(o.updated_at);
 if(!exactDay(o.start_date)||!exactDay(o.end_date)||o.start_date>o.end_date||o.start_date>today||o.end_date<today)return "source_validity";
 if(!Number.isFinite(created)||!Number.isFinite(updated)||created>updated||updated>now)return "source_timestamp";
 if(!clean(o.title,200))return "source_title";
 if(o.offer_type==="coupon"&&!(typeof o.coupon_code==="string"&&/^[A-Za-z0-9](?:[A-Za-z0-9_.+% -]{0,78}[A-Za-z0-9_.+%-])?$/.test(o.coupon_code))||o.offer_type==="deal"&&o.coupon_code)return "source_coupon_format";
 if(!linked(o.tracking_url))return "source_cid_or_target";

 return "source_content_policy";
}
function campaignReason(c,o,m){
 if(!c||c.id!==o.campaign_id)return "campaign_identity";
 if(!["approved","open"].includes(c.access_status))return "campaign_access";
 const domain=safeUrl(String(c.domain||"").includes("://")?c.domain:"https://"+String(c.domain||""));
 if(!domain||!hostIs(new URL(m).hostname,domain.hostname.replace(/^www\./,"")))return "campaign_domain";
 if(!region(c,o))return "campaign_market";
 const family=restricted(m,c,o);if(["myntra","ajio","meesho"].includes(family)||family&&c.access_status!=="approved")return "campaign_brand_policy";
 if(!automaticTerms(c,o))return "commission_terms";
 const rows=o.categories,category=!/\b(?:site[ -]?wide|store[ -]?wide|all (?:products|orders|items)|entire (?:store|range|collection))\b/i.test([o.title,o.description,o.terms].join(" "))&&Array.isArray(rows)&&rows.length===1&&Number.isSafeInteger(rows[0]?.id)&&typeof rows[0]?.name==="string"?rows[0].name:"";
 const p=positiveCuelinksCommission({campaign:c,verifiedCategory:category,applicableTermsVerified:true,requestedCurrency:"INR"});
 if(!p.eligible)return ({CAMPAIGN_DETAIL_REQUIRED:"commission_detail",CAMPAIGN_ACCESS_NOT_APPROVED:"campaign_access",NOT_CPS:"commission_not_cps",PAYOUT_CURRENCY_UNKNOWN:"commission_currency",APPLICABLE_TERMS_UNVERIFIED:"commission_terms",CATEGORY_BREAKDOWN_UNVERIFIED:"commission_breakdown",PAYOUT_EXCLUSION:"commission_exclusion",CAMPAIGN_PAYOUT_NOT_POSITIVE:"commission_zero_or_unknown",CATEGORY_BREAKDOWN_MALFORMED:"commission_breakdown",CATEGORY_EXCLUSION:"commission_exclusion",MIXED_OR_UNKNOWN_CATEGORY_RATES:"commission_mixed_or_unknown",VERIFIED_CATEGORY_REQUIRED:"commission_category",CATEGORY_NOT_UNAMBIGUOUS:"commission_category",CATEGORY_PAYOUT_NOT_POSITIVE:"commission_zero_or_unknown",CAMPAIGN_PAYOUT_CONTRADICTION:"commission_contradiction"}[p.reason]||"commission_unverified");
 if(c.deeplink_allowed!==true)return "media_deeplink";
 if(c.social_media_publishers_allowed!==true)return "media_social";
 const lists=[c.media?.allowed,c.media?.disallowed,c.platforms?.allowed,c.platforms?.disallowed];
 if(lists.some(x=>!Array.isArray(x)||!x.every(v=>typeof v==="string")))return "media_breakdown";
 const [a,d,pf,pd]=lists.map(x=>x.map(norm)),formats=o.offer_type==="coupon"?["coupon","coupons"]:["deal","deals"],social=["telegram","social media","social networking"],web=["web","mobile web","desktop web"];
 if(!a.some(x=>social.includes(x))||d.some(x=>[...social,"api traffic","all","all media"].includes(x)))return "media_telegram_or_api";
 if(!a.some(x=>formats.includes(x))||d.some(x=>formats.includes(x)))return "media_offer_format";
 if(!pf.some(x=>web.includes(x))||pd.some(x=>[...web,"all"].includes(x)))return "media_platform";
 return "media_terms";
}

async function scanPage(cue,page,now,holds={}){
 const today=new Date(now).toISOString().slice(0,10),r=await cue.query("/offers",{channel_id:String(CID),valid_on:today,sort:"id",order:"asc",per_page:"100",page:String(page)});
 if(r.status!=="ok"){bump(holds,providerReason("source_page",r.status));return {status:r.status};}
 if(!Array.isArray(r.data)||r.data.length>100){bump(holds,"source_page_invalid_pagination");return {status:"invalid_pagination"};}
 const next=pagination(r.meta,page,r.data.length);if(!next){bump(holds,"source_page_invalid_pagination");return {status:"invalid_pagination"};}
 const pending=[];for(const o of r.data){if(!current(o,now)||!linked(o.tracking_url)){bump(holds,sourceReason(o,now));continue;}pending.push({offer_id:o.id,campaign_id:o.campaign_id,valid_until:o.end_date,source_created_ms:stamp(o.created_at),source_updated_ms:stamp(o.updated_at),source_title_hash:hash(o.title)});}
 return {status:"ok",next,pending,scanned:r.data.length};
}
async function inspectOne(cue,item,state,now){
 const detail=await cue.query("/offers/"+item.offer_id,{channel_id:String(CID)});
 if(detail.status!=="ok")return {status:detail.status==="not_found"?"held":"transient",reason:providerReason("detail",detail.status)};
 const o=detail.data;
 if(!current(o,now))return {status:"held",reason:sourceReason(o,now)};
 if(o.id!==item.offer_id||o.campaign_id!==item.campaign_id||stamp(o.created_at)!==item.source_created_ms||stamp(o.updated_at)<item.source_updated_ms||stamp(o.updated_at)===item.source_updated_ms&&hash(o.title)!==item.source_title_hash)return {status:"held",reason:"detail_revision_mismatch"};
 const m=linked(o.tracking_url);if(!m)return {status:"held",reason:"detail_cid_or_target"};
 const key=merchantKey(m);if(already(state,o,key))return {status:"held",reason:"archived_or_receipt_duplicate"};
 const cr=await cue.query("/campaigns/"+o.campaign_id,{currency:"INR"});
 if(cr.status!=="ok")return {status:cr.status==="not_found"?"held":"transient",reason:providerReason("campaign",cr.status)};
 const c=cr.data;if(!permitted(c,o,m))return {status:"held",reason:campaignReason(c,o,m)};
 const ar=await cue.query("/links/convert",{},{url:m,shorten:false,subid:"telegram",channel_id:CID,referral_url:SITE});
 if(ar.status!=="ok")return {status:"transient",reason:providerReason("conversion",ar.status)};
 const a=ar.data;
 if(a?.affiliated!==true||a.campaign?.id!==o.campaign_id||merchant(a.original_url)!==m||linked(a.tracking_url)!==m)return {status:"conversion_unverified",reason:a?.affiliated!==true?"conversion_not_affiliated":a.campaign?.id!==o.campaign_id?"conversion_campaign_mismatch":merchant(a.original_url)!==m?"conversion_original_mismatch":"conversion_cid_or_target"};
 return {status:"eligible",offer:o,campaign:c,key,link:a.tracking_url};
}
async function runPrimary(env,{fetcher=fetch,store,now=Date.now(),verify=preflight,relayRunner}={}){
 const result={status:"configuration_hold",sent:0,source_holds:{},candidate_holds:{}},deadline=Date.now()+45000;
 if(!gates(env))return result;
 const stateStore=store||makeGitStore(env,fetcher),snapshot=await stateStore.load(),s=snapshot?.state;
 if(!stateValid(s,env.DLO_TELEGRAM_OWNERSHIP_EPOCH,now))return {...result,status:"receipt_state_hold"};
 const slot=Math.floor(now/SLOT);if(s.receipts.some(x=>Math.floor(x.attempted_ms/SLOT)===slot))return {...result,status:"slot_already_attempted"};
 const relayMode=env.DLO_SOURCE_RELAY_ENABLED==="1";
 if(!relayMode&&!(await verify(env,fetcher))?.ready)return {...result,status:"channel_preflight_hold"};
 const cue=makeCue(env,fetcher,deadline,relayMode?8:18),today=new Date(now).toISOString().slice(0,10);
 let page=s.scan_page||1,pending=[],scanned=0,inspected=0,relayCursor=s.relay_cursor||{page:1,offset:0},relayStatus="disabled",tgReady=true,providerHold=false,recoveryCursor=s.relay_recovery_cursor||null,recoveryTurn=s.relay_recovery_turn===true;
 for(const x of s.pending_offers||[]){if(x.valid_until<today){bump(result.source_holds,"source_validity");continue;}if(s.blocked_offer_ids.includes(x.offer_id)||s.receipts.some(r=>r.offer_id===x.offer_id)){bump(result.source_holds,"archived_or_receipt_duplicate");continue;}pending.push(x);}
 if(relayMode){
  // One official listing per existing natural job, never fall back to a second list.
  // Lazy import avoids the pagination module's circular dependency during startup.
  const collect=relayRunner||require("./dlo-source-relay-sender.cjs").runSignedRelay;
  const seen=new Set(pending.map(x=>x.offer_id)),capacity=300-pending.length;
  // Forward scans retain every new Telegram pointer before advancing. Recovery
  // scans never change that cursor: an independent bounded sweep can still
  // deliver website/Facebook evidence while the Telegram queue is full.
  const recovering=capacity===0||!!recoveryCursor&&recoveryTurn;
  const cursor=recovering?(recoveryCursor||relayCursor):relayCursor;
  let overflow=false;
  try{
   const relay=await collect(env,{fetcher,cursor,clock:()=>now,rotateSources:true,maxCalls:10,deadlineMs:20000,maxCandidates:recovering?4:Math.min(4,capacity),onCandidates:items=>{
    if(recovering)return;
    for(const x of items){
     if(s.blocked_offer_ids.includes(x.offer_id)||s.receipts.some(r=>r.offer_id===x.offer_id)||seen.has(x.offer_id))continue;
     if(pending.length>=300){overflow=true;continue;}
     pending.push(x);seen.add(x.offer_id);
    }
   }});
   relayStatus=relay.relay||relay.status||"held";scanned=relay.scanned||0;providerHold=relay.status==="provider_hold";
   const acknowledged=relay.status==="collected"&&["accepted","accepted_with_holds","not_sent"].includes(relay.relay);
   if(recovering){
    recoveryCursor=acknowledged?(relay.nextCursor||cursor):cursor;
    if(acknowledged&&recoveryCursor.page===relayCursor.page&&recoveryCursor.offset===relayCursor.offset&&recoveryCursor.source===relayCursor.source)recoveryCursor=null;
    recoveryTurn=false;
   }else if(!overflow&&relay.status==="collected"&&relay.scanCursor){
    if(!acknowledged&&!recoveryCursor)recoveryCursor=cursor;
    relayCursor=relay.scanCursor;
    recoveryTurn=!!recoveryCursor;
   }else if(overflow){relayStatus="queue_capacity_hold";}
  }catch{relayStatus="held_or_uncertain";if(recovering)recoveryTurn=false;}
  if(providerHold)tgReady=false;else try{tgReady=!!(await verify(env,fetcher))?.ready;}catch{tgReady=false;}
 }else if(pending.length<=200){
  const scan=await scanPage(cue,page,now,result.source_holds);
  if(scan.status==="ok"){
   page=scan.next;scanned=scan.scanned;
   const seen=new Set(pending.map(x=>x.offer_id));
   for(const x of scan.pending){if(s.blocked_offer_ids.includes(x.offer_id)||s.receipts.some(r=>r.offer_id===x.offer_id)){bump(result.source_holds,"archived_or_receipt_duplicate");continue;}if(seen.has(x.offer_id)){bump(result.source_holds,"queue_duplicate");continue;}pending.push(x);seen.add(x.offer_id);}
  }
 }
 let chosen=null;const inspectedIds=new Set();
 while(tgReady&&pending.length&&inspected<4&&!cue.halted&&Date.now()<=deadline){
  const ix=pending.findIndex(x=>!inspectedIds.has(x.offer_id));if(ix<0)break;
  const [x]=pending.splice(ix,1);inspected++;inspectedIds.add(x.offer_id);
  const checked=await inspectOne(cue,x,s,now);
  if(checked.reason)bump(result.candidate_holds,checked.reason);
  if(checked.status==="transient"){
   // Provider-wide rate/auth pause preserves item; individual transient failure
   // rotates behind other candidates. After two transient inspections defer it
   // to the next full feed sweep, not a permanent exclusion.
   if(cue.halted)pending.unshift(x);
   else if((x.transient_attempts||0)<1)pending.push({...x,transient_attempts:1});
   continue;
  }
  if(checked.status==="eligible"){chosen=checked;break;}
 }
 let next={...s,scan_page:page,pending_offers:pending,...(relayMode?{relay_cursor:relayCursor,relay_recovery_cursor:recoveryCursor,relay_recovery_turn:recoveryTurn}:{})};
 if(relayMode)result.relay_status=relayStatus;
 if(!stateValid(next,env.DLO_TELEGRAM_OWNERSHIP_EPOCH,now))return {...result,status:"receipt_state_hold"};
 if(chosen)next={...next,receipts:[...s.receipts,{offer_id:chosen.offer.id,merchant_key:chosen.key,attempted_ms:now,attempt_id:randomUUID()}]};
 const changed=JSON.stringify(next)!==JSON.stringify(s);
 if(!changed)return {...result,status:providerHold||cue.halted?"provider_hold":!tgReady?"channel_preflight_hold":"no_eligible_offer",scanned,queued:pending.length,inspected,scan_page:page};
 if(Date.now()>deadline)return {...result,status:"runtime_hold",scanned,queued:pending.length};
 let committed=false;try{committed=await stateStore.reserve(snapshot,next)===true;}catch{}
 if(!committed)return {...result,status:"receipt_or_cursor_held_uncertain"};
 if(!chosen)return {...result,status:providerHold||cue.halted?"provider_hold":!tgReady?"channel_preflight_hold":"no_eligible_offer",scanned,queued:pending.length,inspected,scan_page:page};
 if(Date.now()>deadline)return {...result,status:"reserved_runtime_hold"};
 // Permanent receipt before exactly one send; no retry on timeout, ambiguity or 429.
 const send=await safeJSON(fetcher,"https://api.telegram.org/bot"+env.BOT_TOKEN+"/sendMessage",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:CHAT,text:message(chosen.offer,chosen.campaign,now,s.activated_ms),disable_web_page_preview:true,reply_markup:{inline_keyboard:[[{text:"View verified offer",url:chosen.link}]]}})});
 return send.status==="ok"&&send.data?.ok===true&&id(send.data?.result?.message_id)?{...result,status:"sent",sent:1,scanned,queued:pending.length,scan_page:page}:{...result,status:"send_uncertain",sent:0};
}
// Manual bounded official feed verification; same current/merchant/CPS/media/
// geo and exact conversion logic, no state branch read/write or Telegram send.
async function verifyFeed(env,{fetcher=fetch,now=Date.now(),verify=preflight}={}){
 const report={status:"configuration_hold",scanned:0,checked:0,conversion_verified:0,conversion_unverified:0,held:0,requests:0,source_holds:{},candidate_holds:{}};
 if(!env.BOT_TOKEN||!env.CHANNEL_ID||!env.CUELINKS_API_KEY||env.GITHUB_REPOSITORY!==REPO||env.GITHUB_REF!=="refs/heads/main"||env.GITHUB_EVENT_NAME!=="workflow_dispatch")return report;
 if(!(await verify(env,fetcher))?.ready){report.status="channel_preflight_hold";return report;}
 const cue=makeCue(env,fetcher,Date.now()+45000,18),state={activated_ms:CUTOFF,receipts:[],blocked_offer_ids:[],blocked_merchant_keys:[]};
 let page=1,seen=new Set();
 for(let pages=0;pages<2&&!cue.halted&&cue.conversions<3;pages++){
  const scan=await scanPage(cue,page,now,report.source_holds);if(scan.status!=="ok")break;report.scanned+=scan.scanned;
  for(const item of scan.pending){if(cue.halted||report.checked>=5||cue.conversions>=3)break;if(seen.has(item.offer_id))continue;seen.add(item.offer_id);report.checked++;
   const r=await inspectOne(cue,item,state,now);
   if(r.reason)bump(report.candidate_holds,r.reason);
   if(r.status==="eligible")report.conversion_verified++;else if(r.status==="conversion_unverified")report.conversion_unverified++;else report.held++;
  }
  if(scan.next===1||report.checked>=5)break;page=scan.next;
 }
 report.requests=cue.count;report.status=cue.halted?"provider_hold":"verification_complete";return report;
}
if(require.main===module)(process.argv.includes('--verify-feed')?verifyFeed:runPrimary)(process.env).then(r=>console.log(JSON.stringify(r))).catch(()=>console.log('{"status":"primary_hold","sent":0}'));
module.exports={runPrimary,verifyFeed,makeGitStore,positiveApplicable,permitted,merchantKey,stateValid,physicalProduct,pagination};
