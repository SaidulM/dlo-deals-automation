"use strict";
// Manual diagnostic only. Never generate links, click URLs, request access or publish.
const API="https://developers.cuelinks.com/pub_api/v3";
const MAX_CALLS=18, MAX_CAMPAIGNS=10, PAGE=50;
const TARGETS=[
 {name:"website",id:900102,source:"https://demo-shop.pages.dev/"},
 {name:"telegram",id:900101,source:"https://t.me/DemoDealsChannel"},
 {name:"facebook",id:900103,source:"https://www.facebook.com/profile.php?id=90010000000001"}
];
const ARCHIVE=new Set([990001,990002,990003,990004,990005,990006,990007,990008,990009,990010,990011,990012,990013,990014]);
const DENIED=/(?:amazon|flipkart|meesho|myntra|ajio)/i;
const cleanId=x=>Number.isSafeInteger(Number(x))&&Number(x)>0?Number(x):0;
const status=x=>["open","approved","pending","rejected","blocked","not_applied"].includes(x)?x:"unknown";
const channelStatus=x=>["approved","pending","rejected"].includes(x)?x:"unknown";
function secureUrl(s){try{if(typeof s!=="string"||s.length>3000||/[\x00-\x20\x7f\\]/.test(s))return null;const u=new URL(s);return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&/^[a-z0-9.-]+\.[a-z]{2,}$/.test(u.hostname)&&!u.hostname.endsWith(".")?u:null;}catch{return null;}}
function sameHost(h,d){return !!d&&(h===d||h.endsWith("."+d));}
function merchantDomain(c){const raw=typeof c?.domain==="string"?c.domain.trim():"";const u=secureUrl(raw.includes("://")?raw:"https://"+raw);return u?.hostname?.replace(/^www\./,"")||"";}
function nameSafe(v){return typeof v==="string"&&v.length<=80&&/^[A-Za-z0-9 &()'.,+_-]+$/.test(v)&&!/(?:https?|www\.|[A-Za-z0-9-]+\.[A-Za-z]{2,})/i.test(v)?v:"name_redacted";}
function deniedCampaign(c){return DENIED.test(String(c?.name||c?.campaign_name||""))||DENIED.test(merchantDomain(c));}
function exactSource(row,target){
 if(cleanId(row?.id)!==target.id)return false;
 const u=secureUrl(row?.source_url), e=secureUrl(target.source);
 if(!u||!e||u.hash)return false;
 const cat=String(row?.category||"").toLowerCase().replace(/[^a-z]+/g," ").trim();
 if(target.name==="website")return u.origin===e.origin&&u.pathname==="/"&&!u.search&&["website","blog","website blog","deal coupon website","deal and coupon website"].includes(cat);
 if(target.name==="telegram")return u.origin===e.origin&&u.pathname.toLowerCase().replace(/\/$/,"")===e.pathname.toLowerCase()&&!u.search&&cat==="telegram";
 return u.hostname.replace(/^www\./,"")==="facebook.com"&&u.pathname.replace(/\/$/,"")==="/profile.php"&&u.searchParams.getAll("id").length===1&&u.searchParams.get("id")===e.searchParams.get("id")&&[...u.searchParams.keys()].every(k=>k==="id")&&["facebook","social media","facebook page"].includes(cat);
}
function dateExact(v){return typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;}
function dateCounters(){return {invalid_identity:0,archived:0,excluded_merchant:0,status_not_live:0,invalid_validity_dates:0,not_yet_valid:0,expired:0,duplicate:0,current_valid:0,invalid_creation_timestamp:0,parseable_noncanonical_creation:0,future_creation:0,before_jan1:0,older_than_24h:0,created_1d:0,created_3d:0,created_7d:0,created_older:0,current_exact_cid:0,current_missing_exact_cid:0,current_creation_min:null,current_creation_max:null};}
function observeCurrent(r,now,today,c,seen){
 if(!r||!cleanId(r.id)||!cleanId(r.campaign_id)){c.invalid_identity++;return false;}
 if(ARCHIVE.has(Number(r.id))){c.archived++;return false;}
 if(DENIED.test(String(r.campaign_name||""))){c.excluded_merchant++;return false;}
 const tracking=secureUrl(r.tracking_url),dest=secureUrl(tracking?.searchParams.get("url"));
 if(dest&&DENIED.test(dest.hostname)){c.excluded_merchant++;return false;}
 if(r.status!=="live"){c.status_not_live++;return false;}
 if(!dateExact(r.start_date)||!dateExact(r.end_date)||r.start_date>r.end_date){c.invalid_validity_dates++;return false;}
 if(r.start_date>today){c.not_yet_valid++;return false;}
 if(r.end_date<today){c.expired++;return false;}
 if(seen.has(Number(r.id))){c.duplicate++;return false;}
 seen.add(Number(r.id));c.current_valid++;
 const canonical=typeof r.created_at==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(r.created_at);
 const t=canonical?Date.parse(r.created_at):NaN;
 if(!Number.isFinite(t)){c.invalid_creation_timestamp++;if(typeof r.created_at==="string"&&/^\d{4}-\d{2}-\d{2}/.test(r.created_at)&&Number.isFinite(Date.parse(r.created_at)))c.parseable_noncanonical_creation++;return true;}
 if(t>now){c.future_creation++;return true;}
 const day=new Date(t).toISOString().slice(0,10);
 if(!c.current_creation_min||day<c.current_creation_min)c.current_creation_min=day;
 if(!c.current_creation_max||day>c.current_creation_max)c.current_creation_max=day;
 if(t<Date.parse("2027-01-01T00:00:00Z"))c.before_jan1++;
 const age=now-t;if(age>86400000)c.older_than_24h++;
 c[age<=86400000?"created_1d":age<=3*86400000?"created_3d":age<=7*86400000?"created_7d":"created_older"]++;
 return true;
}
function freshOffer(r,now,today){
 if(!r||r.status!=="live"||!cleanId(r.id)||ARCHIVE.has(Number(r.id))||!cleanId(r.campaign_id)||DENIED.test(String(r.campaign_name||"")))return false;
 if(!dateExact(r.start_date)||!dateExact(r.end_date)||r.start_date>today||r.end_date<today||typeof r.created_at!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(r.created_at))return false;
 const t=Date.parse(r.created_at);return Number.isFinite(t)&&t<=now&&t>=now-86400000&&t>=Date.parse("2027-01-01T00:00:00Z");
}
function exactTracking(r,cid){
 const u=secureUrl(r.tracking_url);
 if(!u||!["clnk.in","linksredirect.com"].some(d=>sameHost(u.hostname,d))||u.searchParams.getAll("cid").length!==1||u.searchParams.get("cid")!==String(cid)||u.searchParams.getAll("url").length!==1)return null;
 const merchant=secureUrl(u.searchParams.get("url"));return merchant&&!DENIED.test(merchant.hostname)?merchant:null;
}
const MEDIA=["banner","deals","coupon","coupons","content","content sites","website","blog","blogs","social media","social networking","telegram","facebook","pinterest","instagram","youtube","email","email text","email html","cashback","native ads","pop traffic","ppc","display","push","incent","incentive","search ads","affiliate network"];
const PLATFORM=["web","mobile web","desktop web","android app","ios app","windows"];
function labels(list,known){const values=Array.isArray(list)?list:[];const norm=values.filter(x=>typeof x==="string").map(x=>x.toLowerCase().replace(/[^a-z0-9]+/g," ").trim());return {known:[...new Set(norm.filter(x=>known.includes(x)))].sort(),other:values.length-norm.filter(x=>known.includes(x)).length};}
function mediaProof(c){
 const ma=labels(c?.media?.allowed,MEDIA),md=labels(c?.media?.disallowed,MEDIA),pa=labels(c?.platforms?.allowed,PLATFORM),pd=labels(c?.platforms?.disallowed,PLATFORM);
 const a=ma.known,d=md.known,web=pa.known.some(x=>["web","mobile web","desktop web"].includes(x))&&!pd.known.some(x=>["web","mobile web","desktop web"].includes(x));
 const approved=["open","approved"].includes(status(c?.access_status)),india=Array.isArray(c?.countries)&&c.countries.some(x=>x?.iso==="IN"||x?.id===252);
 const payout=Array.isArray(c?.payout_categories)?c.payout_categories.filter(x=>x&&x.is_header!==true):[];
 const allZero=payout.length>0&&payout.every(x=>/^(?:0+(?:\.0+)?(?:\s*%)?|not payable|non payable|no commission|excluded)$/i.test(String(x.payout??"").trim())||/\b(?:non affiliate|not payable|excluded)\b/i.test(String(x.name||"")));
 const common=approved&&india&&web&&!allZero&&!deniedCampaign(c)&&!!merchantDomain(c);
 const social=common&&c?.social_media_publishers_allowed!==false&&!d.includes("social media")&&!d.includes("social networking");
 const website=common&&a.some(x=>["deals","coupon","coupons","content","content sites","website","blog","blogs"].includes(x))&&!d.some(x=>["deals","coupon","coupons","content","content sites","website","blog","blogs"].includes(x));
 return {access_status:status(c?.access_status),india_in_campaign:india,allowed_media:ma.known,disallowed_media:md.known,other_media_labels:ma.other+md.other,website,telegram:social&&a.includes("telegram")&&!d.includes("telegram"),facebook:social&&a.includes("facebook")&&!d.includes("facebook"),pinterest_media_only:social&&a.includes("pinterest")&&!d.includes("pinterest"),deeplink_allowed:c?.deeplink_allowed===true};
}
async function readBounded(r){
 if(Number(r.headers.get("content-length"))>2000000||!r.body)return null;
 const reader=r.body.getReader(),decoder=new TextDecoder();let txt="",n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>2000000){await reader.cancel();return null;}txt+=decoder.decode(value,{stream:true});}return JSON.parse(txt+decoder.decode());}catch{return null;}finally{reader.releaseLock();}
}
async function diagnose({key,fetchImpl=fetch,now=Date.now()}={}){
 const result={mode:"manual_GET_only",status:"ok",api_requests:0,lists:{},channels:{},brands:[],commission_verified:0,notes:["One bounded page per account filter/channel; not exhaustive.","Candidate counts are NOT confirmed commission, live stock or Pinterest eligibility.","Five owner-excluded brands not considered. Current-valid diagnostics are exploratory and never relax publication gates."]};
 if(typeof key!=="string"||!key.trim()){result.status="credential_missing";return result;}
 const today=new Date(now).toISOString().slice(0,10);let halt="";
 async function get(path,params={}){
  if(halt)return {state:"stopped_"+halt};
  if(result.api_requests>=MAX_CALLS)return {state:"budget"};
  // Only internal fixed GET paths with numeric IDs. No arbitrary endpoint or redirect.
  if(!/^\/(?:channels\/[1-9]\d*|campaigns(?:\/[1-9]\d*)?|offers)$/.test(path))return {state:"path_rejected"};
  result.api_requests++;
  try{
   const query=new URLSearchParams(params),r=await fetchImpl(API+path+(query.size?"?"+query:""),{method:"GET",headers:{Authorization:"Token "+key,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(5000)});
   if(!r.ok){if(r.status===401||r.status===429)halt=r.status===401?"auth_denied":"rate_limit";return {state:"http_"+r.status};}
   const body=await readBounded(r);return body&&Object.hasOwn(body,"data")?{state:"ok",data:body.data}:{state:"invalid_response"};
  }catch{return {state:"network_error"};}
 }
 const samples=new Set(),targetRows={};
 for(const target of TARGETS){
  const r=await get("/channels/"+target.id),match=r.state==="ok"&&exactSource(r.data,target);
  result.channels[target.name]={check:r.state,owned_exact_source:match,approval:match?channelStatus(r.data.status):"unknown",offer_page:"not_checked",scanned:0,fresh:0,exact_cid_merchant:0,media_candidates:0,unreviewed:0,date_diagnostics:dateCounters()};
 }
 for(const access of ["approved","open"]){
  const r=await get("/campaigns",{access_status:access,country_id:"252",per_page:String(PAGE),page:"1",sort:"updated_at",order:"desc"});
  const rows=r.state==="ok"&&Array.isArray(r.data)?r.data.slice(0,PAGE):[];
  const eligible=rows.filter(c=>cleanId(c?.id)&&status(c.access_status)===access&&!deniedCampaign(c)&&merchantDomain(c));
  eligible.forEach(c=>samples.add(cleanId(c.id)));result.lists[access]={check:r.state,scanned:rows.length,nonexcluded_access_candidates:eligible.length};
 }
 const distinct=new Map(),currentTg=[];
 for(const target of TARGETS){
  const entry=result.channels[target.name];if(!entry.owned_exact_source)continue;
  const r=await get("/offers",{channel_id:String(target.id),valid_on:today,sort:"created_at",order:"desc",per_page:String(PAGE),page:"1"});
  entry.offer_page=r.state;
  const rows=r.state==="ok"&&Array.isArray(r.data)?r.data.slice(0,PAGE):[];entry.scanned=rows.length;
  const seen=new Set(),currentSeen=new Set();targetRows[target.name]=[];
  for(const row of rows){
   if(observeCurrent(row,now,today,entry.date_diagnostics,currentSeen)){
    const merchant=exactTracking(row,target.id);
    entry.date_diagnostics[merchant?"current_exact_cid":"current_missing_exact_cid"]++;
    if(target.name==="telegram"){
     const cid=cleanId(row.campaign_id);currentTg.push({cid,merchant});
     if(!distinct.has(cid))distinct.set(cid,0);
    }
   }
   if(!freshOffer(row,now,today)||seen.has(Number(row.id)))continue;
   seen.add(Number(row.id));entry.fresh++;
   const merchant=exactTracking(row,target.id);if(!merchant)continue;
   const cid=cleanId(row.campaign_id);entry.exact_cid_merchant++;
   targetRows[target.name].push({cid,merchant});
   distinct.set(cid,(distinct.get(cid)||0)+1);
  }
 }
 const ordered=[...distinct.keys()].sort((a,b)=>(samples.has(b)-samples.has(a))||(distinct.get(b)-distinct.get(a))||a-b).slice(0,MAX_CAMPAIGNS);
 const checked=new Map();
 for(const id of ordered){
  const r=await get("/campaigns/"+id);
  if(r.state!=="ok"||cleanId(r.data?.id)!==id){checked.set(id,null);continue;}
  const c=r.data;if(deniedCampaign(c)){checked.set(id,null);continue;}
  const proof=mediaProof(c),domain=merchantDomain(c);
  const brand={campaign_id:id,brand:typeof c.name==="string"&&c.name.includes(key)?"name_redacted":nameSafe(c.name),in_bounded_access_list:samples.has(id),...proof,current_telegram:{sample:0,exact_domain_cid:0,media_candidates:0},fresh_pinned:{website:0,telegram:0,facebook:0},media_candidates:{website:0,telegram:0,facebook:0}};
  if(!["approved","open"].includes(proof.access_status)||!domain){checked.set(id,null);continue;}
  checked.set(id,{brand,domain});
 }
 for(const target of TARGETS){
  const entry=result.channels[target.name];for(const x of targetRows[target.name]||[]){
   const c=checked.get(x.cid);
   if(!c){entry.unreviewed++;continue;}
   if(!sameHost(x.merchant.hostname,c.domain))continue;
   const b=c.brand;b.fresh_pinned[target.name]++;
   if(entry.approval==="approved"&&b[target.name]&&(b.deeplink_allowed||x.merchant.pathname==="/"&&!x.merchant.search&&!x.merchant.hash)){
    b.media_candidates[target.name]++;entry.media_candidates++;
   }
  }
 }
 for(const x of currentTg){
  const c=checked.get(x.cid);if(!c)continue;
  const b=c.brand;b.current_telegram.sample++;
  if(!x.merchant||!sameHost(x.merchant.hostname,c.domain))continue;
  b.current_telegram.exact_domain_cid++;
  if(result.channels.telegram.approval==="approved"&&b.telegram&&(b.deeplink_allowed||x.merchant.pathname==="/"&&!x.merchant.search&&!x.merchant.hash))b.current_telegram.media_candidates++;
 }
 result.brands=[...checked.values()].filter(x=>x&&(x.brand.current_telegram.sample||Object.values(x.brand.fresh_pinned).some(Boolean))).map(x=>x.brand).sort((a,b)=>Object.values(b.media_candidates).reduce((n,x)=>n+x,0)-Object.values(a.media_candidates).reduce((n,x)=>n+x,0)||a.campaign_id-b.campaign_id);
 if(halt)result.status=halt;return result;
}

const TARGET_MERCHANTS=["MyWellnessKart","Global republic","Sunveno","Miraggio"];
const ADULT=/\b(?:adult|sex(?:ual)?|erotic|porn(?:ography)?|domina|vibrator|lingerie sex|dating)\b/i;
const nameNorm=s=>String(s||"").toLowerCase().replace(/[^a-z0-9]/g,"");
function relevantOffer(r){
 const title=String(r?.title||""),desc=String(r?.description||""),terms=String(r?.terms||"");
 if(ADULT.test(title+" "+desc+" "+terms)||/\b(?:software|subscription|hosting|credit card|loans?|cashback|webinar|online course|crypto|ebook)\b/i.test(title))return "";
 const text=title+" "+(Array.isArray(r?.categories)?r.categories.map(x=>String(x?.name||"")).join(" "):"");
 const cat=/\b(?:beauty|cosmetics?|skincare|makeup|shampoo|perfume|grooming|serums?|cream|face wash|personal care)\b/i.test(text)?"Beauty & Cosmetics":/\b(?:jewell?ery|necklaces?|earrings?|bracelets?|bangles?|pendants?|rings?)\b/i.test(text)?"Jewelry":/\b(?:electronics?|devices?|earbuds?|headphones?|laptops?|smartphones?|phones?|chargers?|power banks?|tablets?|gadgets?|speakers?|cameras?)\b/i.test(text)?"Electronics & Devices":/\b(?:home|decor|living|furniture|lamps?|curtains?|bedding|cushions?|cookware|bottles?|kitchen)\b/i.test(text)?"Home Decor":/\b(?:fashion|clothing|apparel|outfits?|shirts?|tops?|trousers?|jeans|dresses?|bags?|handbags?|backpacks?|kurt[ai]s?|sarees?|jackets?)\b/i.test(text)?"Outfits & Fashion":/\b(?:shoes?|footwear|sneakers?|sandals?|slippers?|boots?|heels?)\b/i.test(text)?"Shoes & Footwear":"";
 if(!cat)return "";
 if(r.offer_type==="coupon"&&typeof r.coupon_code==="string"&&/^[A-Za-z0-9_-]{1,40}$/.test(r.coupon_code))return "coupon";
 if(r.offer_type==="deal"&&!r.coupon_code&&/\b(?:earbuds?|headphones?|laptops?|smartphones?|phones?|chargers?|power banks?|tablets?|speakers?|cameras?|lamps?|curtains?|cushions?|bottles?|shirts?|tops?|trousers?|jeans|dresses?|handbags?|backpacks?|kurt[ai]s?|sarees?|jackets?|shoes?|sneakers?|sandals?|slippers?|boots?|heels?|necklaces?|earrings?|bracelets?|bangles?|pendants?|rings?|shampoo|perfume|serums?|cream|face wash)\b/i.test(title)&&!/\b(?:sitewide|storewide|all orders|any order|first order|entire collection|all products)\b/i.test(title))return "physical_product";
 return "";
}
async function discoverTelegram({key,fetchImpl=fetch,now=Date.now()}={}){
 const result={mode:"telegram_targeted_manual_GET_only",status:"ok",api_requests:0,telegram_approval:"unknown",campaign_searches:[],campaign_details_checked:0,offer_pages:0,offers_sampled:0,brands:[],candidates:[],commission_verified:0,notes:["Official campaign list offers no media filter; target named campaigns plus bounded social-enabled discovery. Generic social permission never qualifies.","Nonarchived currently valid candidates may predate Jan1. Unknown historical duplication; not previously unseen across all runs.","Public guidance names below are hypotheses, not account approval; physical-product/coupon candidates are not verified commission or stock."]};
 if(typeof key!=="string"||!key.trim()){result.status="credential_missing";return result;}
 let halt="";const today=new Date(now).toISOString().slice(0,10), target=TARGETS.find(x=>x.name==="telegram");
 async function get(path,params={}){
  if(halt)return {state:"stopped_"+halt};
  if(result.api_requests>=30)return {state:"budget"};
  if(!/^\/(?:channels\/[1-9]\d*|campaigns(?:\/[1-9]\d*)?|offers)$/.test(path))return {state:"path_rejected"};
  result.api_requests++;
  try{
   const query=new URLSearchParams(params),r=await fetchImpl(API+path+(query.size?"?"+query:""),{method:"GET",headers:{Authorization:"Token "+key,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(5000)});
   if(!r.ok){if(r.status===401||r.status===429)halt=r.status===401?"auth_denied":"rate_limit";return {state:"http_"+r.status};}
   const body=await readBounded(r);return body&&Object.hasOwn(body,"data")?{state:"ok",data:body.data}:{state:"invalid_response"};
  }catch{return {state:"network_error"};}
 }
 const ch=await get("/channels/"+target.id);
 if(ch.state!=="ok"||!exactSource(ch.data,target)||ch.data.status!=="approved"){result.status=halt||"telegram_channel_unapproved_or_unverified";return result;}
 result.telegram_approval="approved";
 const ids=new Map();
 const eligibleList=c=>cleanId(c?.id)&&["approved","open"].includes(status(c.access_status))&&!deniedCampaign(c)&&!ADULT.test(String(c.name||""))&&merchantDomain(c);
 for(const name of TARGET_MERCHANTS){
  const r=await get("/campaigns",{q:name,per_page:"15",page:"1"});
  const rows=r.state==="ok"&&Array.isArray(r.data)?r.data.slice(0,15):[];
  const matched=rows.filter(c=>eligibleList(c)&&nameNorm(c.name)===nameNorm(name));
  matched.forEach(c=>ids.set(cleanId(c.id),{targeted:true,social:c.social_media_publishers_allowed===true}));
  result.campaign_searches.push({public_guidance_name:name,check:r.state,matching_open_or_approved:matched.length});
 }
 for(const access of ["approved","open"]){
  const r=await get("/campaigns",{access_status:access,country_id:"252",per_page:"50",page:"1",sort:"epc_7d",order:"desc"});
  const rows=r.state==="ok"&&Array.isArray(r.data)?r.data.slice(0,50):[];
  rows.filter(c=>eligibleList(c)&&c.social_media_publishers_allowed===true).forEach(c=>{if(!ids.has(cleanId(c.id)))ids.set(cleanId(c.id),{targeted:false,social:true});});
  result.campaign_searches.push({access_filter:access,check:r.state,social_enabled_nonexcluded:rows.filter(c=>eligibleList(c)&&c.social_media_publishers_allowed===true).length});
 }
 const eligible=[];
 for(const [id,source] of [...ids].sort((a,b)=>Number(b[1].targeted)-Number(a[1].targeted)).slice(0,20)){
  if(halt)break;
  const r=await get("/campaigns/"+id);result.campaign_details_checked++;
  if(r.state!=="ok"||cleanId(r.data?.id)!==id||!eligibleList(r.data))continue;
  const c=r.data,proof=mediaProof(c),domain=merchantDomain(c);
  const record={campaign_id:id,brand:typeof c.name==="string"&&c.name.includes(key)?"name_redacted":nameSafe(c.name),targeted_public_guidance:source.targeted,...proof,offer_check:"not_checked",current_nonarchived:0,exact_domain_cid:0,coupon_candidates:0,physical_product_candidates:0,jan1_fresh_candidates:0};
  result.brands.push(record);
  if(proof.telegram&&proof.india_in_campaign&&["open","approved"].includes(proof.access_status))eligible.push({record,domain});
 }
 const seen=new Set();
 for(const {record,domain} of eligible.slice(0,3)){
  if(halt)break;
  const r=await get("/offers",{campaign_id:String(record.campaign_id),channel_id:String(target.id),valid_on:today,sort:"created_at",order:"desc",per_page:"50",page:"1"});result.offer_pages++;record.offer_check=r.state;
  const rows=r.state==="ok"&&Array.isArray(r.data)?r.data.slice(0,50):[];result.offers_sampled+=rows.length;
  const counts=dateCounters();
  for(const row of rows){
   if(cleanId(row?.campaign_id)!==record.campaign_id||!observeCurrent(row,now,today,counts,seen))continue;
   record.current_nonarchived++;
   const merchant=exactTracking(row,target.id);
   if(!merchant||!sameHost(merchant.hostname,domain)||!(record.deeplink_allowed||merchant.pathname==="/"&&!merchant.search&&!merchant.hash))continue;
   record.exact_domain_cid++;
   const kind=relevantOffer(row);if(!kind)continue;
   // A Telegram-specific media allowance cannot override explicit deal/coupon prohibition.
   if(record.disallowed_media.includes(kind==="coupon"?"coupons":"deals")||kind==="coupon"&&record.disallowed_media.includes("coupon"))continue;
   if(!record.allowed_media.some(x=>kind==="coupon"?["coupon","coupons"].includes(x):x==="deals"))continue;
   const canonical=typeof row.created_at==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(row.created_at);
   const created=canonical?Date.parse(row.created_at):NaN;if(!Number.isFinite(created)||created>now)continue;
   const fresh=freshOffer(row,now,today);
   record[kind==="coupon"?"coupon_candidates":"physical_product_candidates"]++;
   if(fresh)record.jan1_fresh_candidates++;
   result.candidates.push({offer_id:cleanId(row.id),campaign_id:record.campaign_id,kind,creation_date:new Date(created).toISOString().slice(0,10),valid_until:row.end_date,jan1_fresh:fresh,commission_verified:false});
  }
 }
 if(halt)result.status=halt;return result;
}

const GEO_REGIONS=["IN","US"];
const GEO_EXCLUDED=/\b(?:adult|sex(?:ual)?|erotic|porn(?:ography)?|domina|vibrator|dating|gambling|casino|betting|sportsbook|lottery|poker|crypto|software|saas|vpn|hosting|subscription|online courses?|webinars?|ebook|insurance|credit cards?|loans?|investment|forex|travel|flights?|hotels?|financial services|digital products?|gift cards?)\b/i;
function geoFamily(c,merchant=""){
 const domain=merchantDomain(c),host=secureUrl(merchant)?.hostname||"",name=String(c?.name||c?.campaign_name||"").toLowerCase();
 for(const family of ["amazon","flipkart","meesho","myntra","ajio"]){
  const domains=family==="amazon"?["amazon.in","amazon.com","amazon.co.uk","amazon.ca","amazon.de","amazon.ae","amazon.sg","amazon.com.au","amazon.fr","amazon.it","amazon.es","amazon.co.jp","amazon.com.br","amazon.com.mx"]:[family+".com",family+".in"];
  if(domains.some(d=>sameHost(domain,d)||sameHost(host,d))||new RegExp("\\b"+family+"\\b").test(name))return family;
 }
 return "";
}
function geoRestricted(c,merchant=""){
 const family=geoFamily(c,merchant);
 return ["ajio","meesho","myntra"].includes(family)||!!family&&status(c.access_status)!=="approved";
}
function geoRegions(c,countryIds){
 return GEO_REGIONS.filter(iso=>Array.isArray(c?.countries)&&c.countries.some(x=>x?.iso===iso&&cleanId(x.id)===countryIds[iso]));
}
function categoryText(c){return Array.isArray(c?.categories)?c.categories.map(x=>typeof x?.name==="string"?x.name:"").join(" "):"";}
function geoCampaignList(c,countryIds){
 return cleanId(c?.id)&&["approved","open"].includes(status(c.access_status))&&c.campaign_type==="CPS"&&!!merchantDomain(c)&&!geoRestricted(c)&&!ADULT.test(String(c.name||""))&&!GEO_EXCLUDED.test(String(c.name||"")+" "+categoryText(c))&&geoRegions(c,countryIds).length>0&&c.social_media_publishers_allowed===true;
}
// HTML is treated as untrusted data, never rendered/executed and never logged.
// A nearby fixed affirmative is required for textual permission; any negative,
// restrictive/conditional or contradictory clause involving Telegram/social media holds.
function telegramTermSignals(html){
 if(typeof html!=="string"||!html.trim()||html.length>200000)return "not_mentioned";
 const plain=html.replace(/<!--[\s\S]*?-->/g," ").replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi," ").replace(/<\/(?:p|li|tr|div|h[1-6])\s*>|<br\s*\/?>/gi,"\n").replace(/<[^>]*>/g," ").replace(/&nbsp;/gi," ").replace(/&amp;/gi,"&").replace(/&(?:apos|#39);/gi,"'").replace(/&quot;/gi,'"').replace(/&#(x[0-9a-f]+|\d+);/gi,(_,raw)=>{const n=raw[0].toLowerCase()==="x"?parseInt(raw.slice(1),16):Number(raw);return n>=32&&n<=126?String.fromCharCode(n):" ";}).replace(/[ \t\r]+/g," ").toLowerCase();
 let positive=false,negative=false,ambiguous=false;
 for(const clause of plain.split(/[\n;.!?]+/).map(x=>x.trim()).filter(Boolean)){
  const tg=/\btelegram\b/.test(clause),social=/\bsocial\s+(?:media|networking)\b/.test(clause);
  if(!tg&&!social)continue;
  const deny=/\b(?:not\s+(?:allowed|permitted|accepted|authori[sz]ed|supported)|disallowed|prohibited|forbidden|banned|restricted|disabled|not\s+permitted|no\s+(?:telegram|social\s+media)|must\s+not|cannot|can['’]?t|do\s+not|strictly\s+no)\b/.test(clause);
  // Paid advertising is explicitly separate from organic social promotion.
  // Only ignore a narrowly identified ad-only prohibition; broad bans still win.
  const adOnly=!tg&&social&&/\b(?:social\s+media\s+ads?|paid\s+social(?:\s+media)?|social\s+media\s+advertising)\b/.test(clause)&&!/(?:organic|all\s+social|any\s+social|social\s+media\s+(?:traffic|promotion|marketing)\b)/.test(clause);
  if(adOnly&&deny)continue;
  const conditional=/\b(?:only\s+if|only\s+with|only\s+after|only\s+for|subject\s+to|prior\s+approval|requires?\s+(?:special\s+)?(?:approval|permission|consent)|pre[- ]?approval|conditional|except|unless|paid\s+(?:ads?|advertising)|not\s+guaranteed|limited\s+to)\b/.test(clause);
  if(deny){negative=true;continue;}
  if(conditional){ambiguous=true;continue;}
  if(tg){
   const fixed=/\btelegram(?:\s+(?:traffic|promotion|promotions|marketing|channels?|posts?|deals?|coupons?|publishers?)){0,3}(?:\s*(?:\/|&|and)\s*whatsapp(?:\s+groups?)?)?\s*(?::|=|-|–)?\s*(?:is\s+|are\s+)?(?:allowed|permitted|accepted|authori[sz]ed)\b/.test(clause)||/\b(?:allowed|permitted|accepted|authori[sz]ed)\s*(?::|=|-|on\b|via\b|through\b|for\b)\s*(?:the\s+)?telegram\b/.test(clause);
   if(fixed)positive=true;
  }
 }
 if(negative&&positive)return "conflict";
 if(negative)return "negative";
 if(ambiguous)return "conditional";
 if(positive)return "positive";
 return /\btelegram\b/.test(plain)?"ambiguous":"not_mentioned";
}
function geoPayout(c){
 const value=String(c?.payout??"").trim(),currency=c?.payout_currency==="INR"?"INR":"unknown";
 // Campaign payout metadata only, never a sale price, profit or guaranteed commission.
 const numeric=x=>typeof x==="string"&&/^\d{1,8}(?:\.\d{1,4})?\s*%?$/.test(x.trim())?Number(x.trim().replace(/\s*%$/,"")):NaN;
 const amount=Number.isFinite(numeric(value))?value:"not_numeric";
 const type=["Per Sale","CPS","Percentage","Fixed","Flat"].includes(c?.payout_type)?c.payout_type:"unspecified";
 const base=numeric(value),categories=Array.isArray(c?.payout_categories)?c.payout_categories.filter(x=>x&&x.is_header!==true):[];
 const rates=categories.map(x=>/\b(?:non affiliate|not payable|non payable|no commission|excluded)\b/i.test(String(x.name||"")+" "+String(x.payout||""))?0:numeric(String(x.payout??"")));
 const allPositive=rates.length>0&&rates.every(x=>Number.isFinite(x)&&x>0),allZero=rates.length>0&&rates.every(x=>x===0);
 let payoutStatus="unknown";
 if(base===0||allZero)payoutStatus="no_payable";
 else if(rates.length&&!allPositive)payoutStatus="mixed_or_ambiguous";
 else if(base>0||allPositive)payoutStatus="positive_campaign_rate";
 const isPercentage=value.endsWith("%")||type==="Percentage";
 const band=payoutStatus!=="positive_campaign_rate"?"not_classified":isPercentage&&Number.isFinite(base)?(base<3?"low":base<8?"medium":"high"):"unclassified_positive";
 return {campaign_payout_value:amount,campaign_payout_currency:currency,campaign_payout_type:type,payout_status:payoutStatus,payout_band:band};
}
function geoMedia(c,countryIds){
 const ma=labels(c?.media?.allowed,MEDIA),md=labels(c?.media?.disallowed,MEDIA),pa=labels(c?.platforms?.allowed,PLATFORM),pd=labels(c?.platforms?.disallowed,PLATFORM);
 const a=ma.known,d=md.known,terms=telegramTermSignals(c.important_info_html),social=a.some(x=>["social media","social networking"].includes(x)),positive=a.includes("telegram")?"structured_explicit":terms==="positive"&&social?"explicit_terms_and_social_allowed":"none";
 const invalidText=["negative","conflict","conditional"].includes(terms);
 const rawDenied=Array.isArray(c?.media?.disallowed)?c.media.disallowed.filter(x=>typeof x==="string").map(x=>x.toLowerCase()):[];
 const structuredDenied=d.some(x=>["telegram","social media","social networking"].includes(x))||rawDenied.some(x=>!/^\s*(?:social\s+media\s+ads?|paid\s+social(?:\s+media)?|social\s+media\s+advertising)\s*$/.test(x)&&(/\b(?:telegram|social\s+(?:media|networking)|api\s+traffic|all\s+media)\b/.test(x)||x.trim()==="all"));
 // Explicit API/data-filling prohibition is a separate safety hold for automation.
 const html=typeof c.important_info_html==="string"&&c.important_info_html.length<=200000?c.important_info_html.replace(/<\/(?:p|li|tr|div)\s*>|<br\s*\/?>/gi,"\n").replace(/<[^>]*>/g," "):"";
 const apiDenied=html.split(/[\n;.!?]+/).some(clause=>/\bapi\s*(?:\/\s*data\s*filling|traffic|access|promotion|publishing)?\b/i.test(clause)&&/\b(?:not\s+(?:allowed|permitted|accepted)|prohibited|forbidden|disallowed|restricted|forbid|must\s+not)\b/i.test(clause));
 const web=pa.known.some(x=>["web","mobile web","desktop web"].includes(x))&&!pd.known.some(x=>["web","mobile web","desktop web"].includes(x));
 const payout=Array.isArray(c?.payout_categories)?c.payout_categories.filter(x=>x&&x.is_header!==true):[],nonpay=x=>/^(?:0+(?:\.0+)?(?:\s*%)?|not payable|non payable|no commission|excluded)$/i.test(String(x.payout??"").trim())||/\b(?:non affiliate|not payable|excluded)\b/i.test(String(x.name||""));
 const allZero=payout.length>0&&payout.every(nonpay)||/^0+(?:\.0+)?(?:\s*%)?$/.test(String(c?.payout??"").trim());
 const baseAllowed=geoCampaignList(c,countryIds)&&web&&!allZero&&!structuredDenied&&!invalidText&&!apiDenied&&c.social_media_publishers_allowed===true;
 const explicit=baseAllowed&&positive!=="none",generic=baseAllowed&&social&&!explicit;
 const deal=a.includes("deals")&&!rawDenied.some(x=>/\bdeals?\b/.test(x)),coupon=a.some(x=>["coupon","coupons"].includes(x))&&!rawDenied.some(x=>/\bcoupons?\b/.test(x));
 const reasons=[];if(positive==="none")reasons.push("explicit_telegram_missing");if(invalidText)reasons.push("terms_"+terms);if(structuredDenied)reasons.push("structured_media_denied");if(apiDenied)reasons.push("api_terms_denied");if(!web)reasons.push("web_platform_unverified");if(c.social_media_publishers_allowed!==true)reasons.push("social_flag_not_true");if(allZero)reasons.push("no_payable_rate");
 return {terms_signal:terms,telegram_permission:explicit?positive:"not_proven",telegram_gate_reasons:reasons,allowed_media:a,disallowed_media:d,other_media_labels:ma.other+md.other,deal_media:explicit&&deal,coupon_media:explicit&&coupon,generic_social_deal_review:generic&&deal,generic_social_coupon_review:generic&&coupon,deeplink_allowed:c.deeplink_allowed===true};
}
function geoOffer(r,c,now,today,cid,seen,key){
 const oid=cleanId(r?.id),domain=merchantDomain(c);
 if(!oid||ARCHIVE.has(oid)||seen.has(oid)||cleanId(r.campaign_id)!==cleanId(c.id)||r.status!=="live"||!dateExact(r.start_date)||!dateExact(r.end_date)||r.start_date>today||r.end_date<today||r.start_date>r.end_date)return null;
 if(GEO_EXCLUDED.test([r.title,r.description,r.terms,categoryText(r)].join(" ")))return null;
 const u=secureUrl(r.tracking_url);
 if(!u||!["clnk.in","linksredirect.com"].some(d=>sameHost(u.hostname,d))||u.searchParams.getAll("cid").length!==1||u.searchParams.get("cid")!==String(cid)||u.searchParams.getAll("url").length!==1)return null;
 const merchant=secureUrl(u.searchParams.get("url"));
 if(!merchant||!sameHost(merchant.hostname,domain)||geoRestricted(c,merchant.href)||!(c.deeplink_allowed===true||merchant.pathname==="/"&&!merchant.search&&!merchant.hash))return null;
 const type=relevantOffer(r);if(!type)return null;
 const time=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(x)?Date.parse(x):NaN;
 const created=time(r.created_at),updated=time(r.updated_at);
 if(!Number.isFinite(created)||created>now||Number.isFinite(updated)&&(updated<created||updated>now))return null;
 seen.add(oid);
 const title=typeof r.title==="string"&&r.title.length<=120&&/^[A-Za-z0-9 &()'.,+_:%₹$!\/-]+$/.test(r.title)&&!/(?:https?|www\.|[A-Za-z0-9-]+\.[A-Za-z]{2,}|@)/i.test(r.title)&&!r.title.includes(key)?r.title:"headline_redacted";
 return {offer_id:oid,campaign_id:cleanId(c.id),kind:type,official_headline:title,creation_date:new Date(created).toISOString().slice(0,10),updated_date:Number.isFinite(updated)?new Date(updated).toISOString().slice(0,10):null,valid_until:r.end_date,jan1_fresh:created>=Date.parse("2027-01-01T00:00:00Z")&&created>=now-86400000,created_dec29_31:created>=Date.parse("2026-12-29T00:00:00Z")&&created<Date.parse("2027-01-01T00:00:00Z"),updated_within_7d:Number.isFinite(updated)&&updated>=now-604800000,commission_verified:false};
}
async function discoverGeoCampaigns({key,fetchImpl=fetch,now=Date.now()}={}){
 const result={mode:"india_usa_campaign_terms_manual_GET_only",status:"ok",api_requests:0,telegram_approval:"unknown",country_lookup:"not_checked",regions:{IN:{campaign_pages:[],details:0,media_candidates:0,current_offers:0,jan1_fresh:0,ongoing_dec29_31:0,updated_within_7d:0,generic_social_media_candidates:0,generic_social_current_offers:0,generic_social_jan1_fresh:0,generic_social_ongoing_dec29_31:0,generic_social_updated_within_7d:0,positive_rate_bands:{low:0,medium:0,high:0,unclassified_positive:0},ambiguous_rate_campaigns:0},US:{campaign_pages:[],details:0,media_candidates:0,current_offers:0,jan1_fresh:0,ongoing_dec29_31:0,updated_within_7d:0,generic_social_media_candidates:0,generic_social_current_offers:0,generic_social_jan1_fresh:0,generic_social_ongoing_dec29_31:0,generic_social_updated_within_7d:0,positive_rate_bands:{low:0,medium:0,high:0,unclassified_positive:0},ambiguous_rate_campaigns:0}},campaign_details_checked:0,offer_pages:0,offers_sampled:0,brands:[],candidates:[],generic_social_review_candidates:[],commission_verified:0,notes:["Cuelinks general network guidance classifies Telegram among social media, but campaign-specific restrictions govern. Generic social candidates are exploratory only; no exact Telegram permission or commission proof is asserted.","Region counts represent campaign country coverage, not product stock, item currency or destination-specific availability; multi-region offers may count in both.","Campaign payout is a reported campaign field, not product price or verified earnings; INR is the only supported API payout currency. Percentage bands are low <3%, medium 3–<8%, high >=8%; ambiguous unit is unclassified, not a priority ranking. Mixed zero/unknown categories are held.","Currently valid nonarchived offers may be older; date, headline or update does not prove a new price drop or previously unseen historical deal.","Bounded first-page campaign lists and at most five offer pages; no conversion, publication or link probing."]};
 if(typeof key!=="string"||!key.trim()){result.status="credential_missing";return result;}
 let halt="";const today=new Date(now).toISOString().slice(0,10),target=TARGETS.find(x=>x.name==="telegram");
 async function get(path,params={}){
  if(halt)return {state:"stopped_"+halt};if(result.api_requests>=27)return {state:"budget"};
  if(!/^\/(?:channels\/[1-9]\d*|countries|campaigns(?:\/[1-9]\d*)?|offers)$/.test(path))return {state:"path_rejected"};
  result.api_requests++;
  try{const q=new URLSearchParams(params),r=await fetchImpl(API+path+(q.size?"?"+q:""),{method:"GET",headers:{Authorization:"Token "+key,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(5000)});
   if(!r.ok){if([401,403,429].includes(r.status))halt=r.status===429?"rate_limit":"auth_denied";return {state:"http_"+r.status};}
   const data=await readBounded(r);return data&&Object.hasOwn(data,"data")?{state:"ok",data:data.data}:{state:"invalid_response"};
  }catch{return {state:"network_error"};}
 }
 const ch=await get("/channels/"+target.id);if(ch.state!=="ok"||!exactSource(ch.data,target)||ch.data.status!=="approved"){result.status=halt||"telegram_channel_unapproved_or_unverified";return result;}
 result.telegram_approval="approved";
 const countries=await get("/countries");result.country_lookup=countries.state;const countryIds={};
 if(countries.state==="ok"&&Array.isArray(countries.data)){
  for(const iso of GEO_REGIONS){const rows=countries.data.filter(x=>x?.iso===iso&&cleanId(x.id));if(rows.length===1)countryIds[iso]=cleanId(rows[0].id);}
 }
 for(const iso of GEO_REGIONS){result.regions[iso].country_id_verified=!!countryIds[iso];result.regions[iso].country_id=countryIds[iso]||null;}
 if(!countryIds.IN||!countryIds.US||countryIds.IN===countryIds.US){result.status=halt||"country_ids_unverified";return result;}
 const queues={IN:[],US:[]};
 for(const iso of GEO_REGIONS)for(const access of ["approved","open"]){
  const r=await get("/campaigns",{country_id:String(countryIds[iso]),campaign_type:"CPS",access_status:access,per_page:"50",page:"1",sort:"updated_at",order:"desc",currency:"INR"});
  const rows=r.state==="ok"&&Array.isArray(r.data)?r.data.slice(0,50):[];
  const selected=rows.filter(c=>geoCampaignList(c,countryIds)&&geoRegions(c,countryIds).includes(iso)&&status(c.access_status)===access);
  result.regions[iso].campaign_pages.push({access,check:r.state,scanned:rows.length,eligible_for_detail:selected.length});
  selected.forEach(c=>{const id=cleanId(c.id);if(!queues[iso].includes(id))queues[iso].push(id);});
 }
 // Fair alternating geographic sampling, unique ID lookups, max 16 total details.
 const ids=[],seenIds=new Set();for(let i=0;i<100&&ids.length<16;i++)for(const iso of GEO_REGIONS){const id=queues[iso][i];if(id&&!seenIds.has(id)&&ids.length<16){ids.push(id);seenIds.add(id);}}
 const eligible=[],review=[];
 for(const id of ids){
  if(halt)break;const r=await get("/campaigns/"+id,{currency:"INR"});result.campaign_details_checked++;
  if(r.state!=="ok"||cleanId(r.data?.id)!==id||!geoCampaignList(r.data,countryIds))continue;
  const c=r.data,regions=geoRegions(c,countryIds),proof=geoMedia(c,countryIds),record={campaign_id:id,brand:typeof c.name==="string"&&c.name.includes(key)?"name_redacted":nameSafe(c.name),access_status:status(c.access_status),campaign_regions:regions,...geoPayout(c),...proof,offer_check:"not_checked",current_offers:0,jan1_fresh:0,ongoing_dec29_31:0,updated_within_7d:0,generic_social_current_offers:0,generic_social_jan1_fresh:0,generic_social_ongoing_dec29_31:0,generic_social_updated_within_7d:0};
  result.brands.push(record);for(const iso of regions){const tally=result.regions[iso];tally.details++;if(record.payout_status==="positive_campaign_rate")tally.positive_rate_bands[record.payout_band]++;else if(record.payout_status==="mixed_or_ambiguous"||record.payout_status==="unknown")tally.ambiguous_rate_campaigns++;}
  if((proof.deal_media||proof.coupon_media)&&record.payout_status==="positive_campaign_rate"){eligible.push({c,record,strict:true});for(const iso of regions)result.regions[iso].media_candidates++;}
  else if((proof.generic_social_deal_review||proof.generic_social_coupon_review)&&record.payout_status==="positive_campaign_rate"){review.push({c,record,strict:false});for(const iso of regions)result.regions[iso].generic_social_media_candidates++;}
 }
 // Prefer geographic diversity: choose one eligible campaign per country first,
 // then fill remaining slots. A multi-region campaign is queried once.
 const chosen=[],chosenIds=new Set(),allCandidates=[...eligible,...review];for(const iso of GEO_REGIONS){const x=allCandidates.find(q=>q.record.campaign_regions.includes(iso)&&!chosenIds.has(q.record.campaign_id));if(x){chosen.push(x);chosenIds.add(x.record.campaign_id);}}
 for(const x of allCandidates)if(chosen.length<5&&!chosenIds.has(x.record.campaign_id)){chosen.push(x);chosenIds.add(x.record.campaign_id);}
 const seenOffers=new Set();
 for(const {c,record,strict} of chosen){
  if(halt)break;
  const r=await get("/offers",{campaign_id:String(record.campaign_id),channel_id:String(target.id),valid_on:today,sort:"created_at",order:"desc",per_page:"50",page:"1"});
  result.offer_pages++;record.offer_check=r.state;const rows=r.state==="ok"&&Array.isArray(r.data)?r.data.slice(0,50):[];result.offers_sampled+=rows.length;
  for(const row of rows){
   const x=geoOffer(row,c,now,today,target.id,seenOffers,key);
   if(!x||!(strict?(x.kind==="coupon"?record.coupon_media:record.deal_media):(x.kind==="coupon"?record.generic_social_coupon_review:record.generic_social_deal_review)))continue;
   const candidate={...x,campaign_regions:record.campaign_regions,telegram_permission_status:strict?"explicit_campaign_terms":"generic_social_review_only"};
   (strict?result.candidates:result.generic_social_review_candidates).push(candidate);
   const prefix=strict?"":"generic_social_";
   for(const counter of [record,...record.campaign_regions.map(iso=>result.regions[iso])]){counter[prefix+"current_offers"]++;if(x.jan1_fresh)counter[prefix+"jan1_fresh"]++;if(x.created_dec29_31)counter[prefix+"ongoing_dec29_31"]++;if(x.updated_within_7d)counter[prefix+"updated_within_7d"]++;}
  }
 }
 if(halt)result.status=halt;return result;
}

const FEED_TARGETS=["Global Republic","Sunveno","MyWellnessKart"];
function feedBaseCampaign(c,countryIds){
 return cleanId(c?.id)&&["approved","open"].includes(status(c.access_status))&&c.campaign_type==="CPS"&&!!merchantDomain(c)&&!geoRestricted(c)&&!ADULT.test(String(c.name||""))&&!GEO_EXCLUDED.test(String(c.name||"")+" "+categoryText(c))&&geoRegions(c,countryIds).length>0;
}
function feedPreCandidate(r,now,today,cid){
 if(!cleanId(r?.id)||ARCHIVE.has(Number(r.id))||!cleanId(r.campaign_id)||r.status!=="live"||!dateExact(r.start_date)||!dateExact(r.end_date)||r.start_date>today||r.end_date<today||r.start_date>r.end_date||!relevantOffer(r)||GEO_EXCLUDED.test([r.campaign_name,r.title,r.description,r.terms,categoryText(r)].join(" ")))return false;
 const created=typeof r.created_at==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(r.created_at)?Date.parse(r.created_at):NaN;
 if(!Number.isFinite(created)||created>now)return false;
 const u=secureUrl(r.tracking_url);if(!u||!["clnk.in","linksredirect.com"].some(d=>sameHost(u.hostname,d))||u.searchParams.getAll("cid").length!==1||u.searchParams.get("cid")!==String(cid)||u.searchParams.getAll("url").length!==1)return false;
 const merchant=secureUrl(u.searchParams.get("url"));return !!merchant&&!["ajio","meesho","myntra"].includes(geoFamily({campaign_name:r.campaign_name},merchant.href));
}
// Network guidance includes Telegram in organic social channels and defers to
// current campaign Allowed/Disallowed Media. This evidence is distinct from
// explicit Telegram fine print and never proves a commission or triggers a send.
function feedPermission(c,geo){
 const complete=typeof c.important_info_html==="string"&&c.important_info_html.length<=200000&&Array.isArray(c?.media?.allowed)&&Array.isArray(c?.media?.disallowed)&&Array.isArray(c?.platforms?.allowed)&&Array.isArray(c?.platforms?.disallowed);
 const generic=complete&&geo.terms_signal==="not_mentioned"&&c.social_media_publishers_allowed===true;
 const explicit=complete&&(geo.deal_media||geo.coupon_media);
 const deal=complete&&(geo.deal_media||generic&&geo.generic_social_deal_review),coupon=complete&&(geo.coupon_media||generic&&geo.generic_social_coupon_review);
 return {terms_fields_complete:complete,preconversion_organic_deal:deal,preconversion_organic_coupon:coupon,telegram_evidence:explicit?geo.telegram_permission:generic&&(deal||coupon)?"network_social_allowed_no_specific_restriction":"not_proven"};
}
async function discoverFeedFirst({key,fetchImpl=fetch,now=Date.now()}={}){
 const result={mode:"feed_first_india_usa_manual_GET_only",status:"ok",api_requests:0,telegram_approval:"unknown",country_lookup:"not_checked",regions:{IN:{country_id:null,preconversion_candidates:0,explicit_telegram:0,network_social:0,jan1_fresh:0,currently_valid_older:0},US:{country_id:null,preconversion_candidates:0,explicit_telegram:0,network_social:0,jan1_fresh:0,currently_valid_older:0}},targets:[],global_offer_pages:[],campaign_details_checked:0,target_offer_pages:[],brands:[],candidates:[],blocked_target_previews:[],commission_verified:0,notes:["Two newest current official global offer pages first; up to three exact named campaign offer pages fill gaps; campaign detail access/media/country verified independently. Bounded sampling, not exhaustive.","Network organic Social Media permission with no campaign-specific restriction is Cuelinks-documented preliminary evidence, distinct from explicit Telegram permission. Every candidate still requires independently attributed affiliated=true conversion and current policy before publication.","Campaign region coverage only; not offer-specific currency, stock or country availability. Positive CPS payout is not guaranteed commission. No date proves a new price drop.","Known targeted campaigns may show a blocked preview; explicit current denials are never overridden. No links, conversion, publishing or account approval requests."]};
 if(typeof key!=="string"||!key.trim()){result.status="credential_missing";return result;}
 const today=new Date(now).toISOString().slice(0,10),target=TARGETS.find(x=>x.name==="telegram");let halt="";
 async function get(path,params={}){
  if(halt)return {state:"stopped_"+halt};if(result.api_requests>=26)return {state:"budget"};
  if(!/^\/(?:channels\/[1-9]\d*|countries|campaigns(?:\/[1-9]\d*)?|offers)$/.test(path))return {state:"path_rejected"};
  result.api_requests++;
  try{const q=new URLSearchParams(params),r=await fetchImpl(API+path+(q.size?"?"+q:""),{method:"GET",headers:{Authorization:"Token "+key,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(5000)});
   if(!r.ok){if([401,403,429].includes(r.status))halt=r.status===429?"rate_limit":"auth_denied";return {state:"http_"+r.status};}
   const data=await readBounded(r);return data&&Object.hasOwn(data,"data")?{state:"ok",data:data.data}:{state:"invalid_response"};
  }catch{return {state:"network_error"};}
 }
 const ch=await get("/channels/"+target.id);
 if(ch.state!=="ok"||!exactSource(ch.data,target)||ch.data.status!=="approved"){result.status=halt||"telegram_channel_unapproved_or_unverified";return result;}
 result.telegram_approval="approved";
 const countries=await get("/countries");result.country_lookup=countries.state;const countryIds={};
 if(countries.state==="ok"&&Array.isArray(countries.data))for(const iso of GEO_REGIONS){const rows=countries.data.filter(x=>x?.iso===iso&&cleanId(x.id));if(rows.length===1)countryIds[iso]=cleanId(rows[0].id);}
 if(!countryIds.IN||!countryIds.US||countryIds.IN===countryIds.US){result.status=halt||"country_ids_unverified";return result;}
 for(const iso of GEO_REGIONS)result.regions[iso].country_id=countryIds[iso];
 const targetIds=new Map();
 for(const name of FEED_TARGETS){
  const r=await get("/campaigns",{q:name,campaign_type:"CPS",page:"1",per_page:"10",currency:"INR"}),rows=r.state==="ok"&&Array.isArray(r.data)?r.data.slice(0,10):[];
  const match=rows.filter(c=>nameNorm(c.name)===nameNorm(name)&&feedBaseCampaign(c,countryIds));
  // At most one unambiguous exact campaign per requested target; no guess/alias.
  if(match.length===1)targetIds.set(cleanId(match[0].id),name);
  result.targets.push({name,check:r.state,exact_access_matches:match.length,campaign_id:match.length===1?cleanId(match[0].id):null});
 }
 const rawOffers=new Map(),discoveryIds=new Set(),globalSeen=new Set();
 for(const page of [1,2]){
  const r=await get("/offers",{channel_id:String(target.id),valid_on:today,sort:"created_at",order:"desc",page:String(page),per_page:"50"});
  const rows=r.state==="ok"&&Array.isArray(r.data)?r.data.slice(0,50):[];let accepted=0;
  for(const row of rows){if(!feedPreCandidate(row,now,today,target.id)||globalSeen.has(cleanId(row.id)))continue;globalSeen.add(cleanId(row.id));const id=cleanId(row.campaign_id);if(!rawOffers.has(id))rawOffers.set(id,[]);rawOffers.get(id).push(row);discoveryIds.add(id);accepted++;}
  result.global_offer_pages.push({page,check:r.state,scanned:rows.length,pre_candidates:accepted});
 }
 // Exact named targets get at most three slots; the rest follow real live feed
 // discovery order, which is newest offers, not high payout or recent campaign edits.
 const ids=[...new Set([...targetIds.keys(),...discoveryIds])].slice(0,16),checked=new Map();
 for(const id of ids){
  if(halt)break;const r=await get("/campaigns/"+id,{currency:"INR"});result.campaign_details_checked++;
  if(r.state!=="ok"||cleanId(r.data?.id)!==id||!feedBaseCampaign(r.data,countryIds))continue;
  const c=r.data,regions=geoRegions(c,countryIds),geo=geoMedia(c,countryIds),payout=geoPayout(c),proof=feedPermission(c,geo);
  const record={campaign_id:id,brand:typeof c.name==="string"&&c.name.includes(key)?"name_redacted":nameSafe(c.name),campaign_regions:regions,access_status:status(c.access_status),targeted:targetIds.has(id),global_source_offers:rawOffers.get(id)?.length||0,...payout,...geo,...proof,offer_page:"not_checked",current_candidates:0,blocked_preview_count:0};
  result.brands.push(record);checked.set(id,{c,record});
 }
 // Only three further pages. First query named eligible/blocked previews with
 // no global offer match; then other proved campaigns to broaden actual offers.
 const targetQueries=[];
 for(const id of targetIds.keys())if(checked.has(id)&&!rawOffers.has(id))targetQueries.push(id);
 for(const [id,{record}] of checked)if(targetQueries.length<3&&record.payout_status==="positive_campaign_rate"&&(record.preconversion_organic_deal||record.preconversion_organic_coupon)&&!targetQueries.includes(id)&&!rawOffers.has(id))targetQueries.push(id);
 for(const id of targetQueries.slice(0,3)){
  if(halt)break;const r=await get("/offers",{campaign_id:String(id),channel_id:String(target.id),valid_on:today,sort:"created_at",order:"desc",page:"1",per_page:"50"});
  const rows=r.state==="ok"&&Array.isArray(r.data)?r.data.slice(0,50):[];let accepted=0;
  checked.get(id).record.offer_page=r.state;for(const row of rows){if(cleanId(row?.campaign_id)!==id||!feedPreCandidate(row,now,today,target.id)||globalSeen.has(cleanId(row.id)))continue;globalSeen.add(cleanId(row.id));if(!rawOffers.has(id))rawOffers.set(id,[]);rawOffers.get(id).push(row);accepted++;}
  result.target_offer_pages.push({campaign_id:id,check:r.state,scanned:rows.length,pre_candidates:accepted});
 }
 const seen=new Set();
 for(const [id,{c,record}] of checked){
  for(const row of rawOffers.get(id)||[]){
   const x=geoOffer(row,c,now,today,target.id,seen,key);if(!x)continue;
   const good=record.payout_status==="positive_campaign_rate"&&(x.kind==="coupon"?record.preconversion_organic_coupon:record.preconversion_organic_deal);
   if(!good){if(record.targeted){record.blocked_preview_count++;result.blocked_target_previews.push({...x,campaign_regions:record.campaign_regions,telegram_evidence:"held_current_campaign_terms"});}continue;}
   record.current_candidates++;
   result.candidates.push({...x,campaign_regions:record.campaign_regions,telegram_evidence:record.telegram_evidence,requires_own_affiliated_conversion:true});
   for(const iso of record.campaign_regions){const t=result.regions[iso];t.preconversion_candidates++;if(record.telegram_evidence==="network_social_allowed_no_specific_restriction")t.network_social++;else t.explicit_telegram++;if(x.jan1_fresh)t.jan1_fresh++;else t.currently_valid_older++;}
  }
 }
 if(halt)result.status=halt;return result;
}
module.exports={diagnose,discoverTelegram,discoverGeoCampaigns,telegramTermSignals,discoverFeedFirst};
if(require.main===module)(process.argv.includes("--feed-first")?discoverFeedFirst:process.argv.includes("--geo-campaigns")?discoverGeoCampaigns:process.argv.includes("--telegram-discovery")?discoverTelegram:diagnose)({key:process.env.CUELINKS_API_KEY}).then(r=>console.log(JSON.stringify(r,null,2))).catch(()=>{console.log('{"status":"diagnostic_failed","commission_verified":0}');process.exitCode=1;});
