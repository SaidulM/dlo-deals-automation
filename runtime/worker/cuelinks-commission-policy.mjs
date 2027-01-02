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
export function positiveCuelinksCommission({ campaign, verifiedCategory, applicableTermsVerified = false, requestedCurrency = "" } = {}) {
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
export async function commissionEvidenceFingerprint(campaign,offer) {
  // Bind the full detail payloads; any provider revision invalidates review, including fine print.
  return digest({campaign,offer});
}
const MAX_REVIEW_AGE=7*86400000;
export function commissionReviews(raw) {
  try { if(typeof raw!=="string"||raw.length>50000)return {}; const x=JSON.parse(raw);return x&&typeof x==="object"&&!Array.isArray(x)?x:{}; }catch{return {};}
}
export function commissionProofCurrent(proof,reviews,destination,offerId,campaignId,now=Date.now()) {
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

export async function reviewedPositiveCommission({campaign,offer,destination,reviews,now=Date.now()}) {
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
