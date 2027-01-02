import {reviewedPositiveCommission} from "./cuelinks-commission-policy.mjs";
import {resolveOfferMarket,officialOfferGeo,sourceAgeMode} from "./shared-deal-source.mjs";
// DLO Facebook publisher: independently gated, explicit opt-in, no scheduler/HTTP routes.
// No imports; compatible with Workers and Node. Never emit raw responses or credentials.
export const FB_CUE_CHANNEL_ID = 900103;
export const FB_SOURCE_URL = "https://www.facebook.com/profile.php?id=90010000000001";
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
export async function facebookTermsFingerprint(c){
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
export async function preflightFacebookCandidate(candidate,cfg,fetcher=fetch,now=Date.now(),validate=undefined,loadRelay=undefined){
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
export async function runFacebookPublisher(candidate,cfg,store,fetcher=fetch,now=Date.now(),validate=undefined,loadRelay=undefined){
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
