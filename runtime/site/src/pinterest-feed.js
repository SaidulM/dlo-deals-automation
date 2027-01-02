import {publicOfferAllowed,renderStorefront} from "./storefront.js";
import {pinCardTitle,pinCanLayout,PIN_WIDTH,PIN_HEIGHT,renderOriginalPinPNG} from "./pinterest-card.js";
const PIN_MAX_ITEMS=20, PIN_DAY=86400000;
const pinEsc=v=>String(v??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
export function pinterestEnabled(env){
 // Disabled by default; native account claim and the Worker PNG route must actually be checked.
 return env.PINTEREST_RSS_ENABLED==="1"&&env.PINTEREST_CLAIM_VERIFIED==="1"&&env.PINTEREST_CARD_RENDER_VERIFIED==="1";
}
function pinTitleMatchesEvidence(row,title){
 // Never advertise a numeric title claim that disagrees with the official projected evidence.
 const percent=[...title.matchAll(/(?:^|[^\d.])(\d{1,2}(?:\.\d{1,2})?)\s*%/g)].map(m=>Number(m[1]));
 if(percent.length){
  const official=/^(Up to )?(\d{1,2}(?:\.\d{1,2})?)% off$/i.exec(row.discount||"");
  if(!official||percent.some(x=>x!==Number(official[2]))||/\bcashback\b/i.test(title)||!!official[1]!==/\b(?:up\s*to|upto)\b/i.test(title))return false;
 }
 const amounts=[...title.matchAll(/(?:\$|\bINR\s*|\bUSD\s*|\bRs\.?\s*)([\d,]+(?:\.\d{1,2})?)/gi)].map(m=>Number(m[1].replaceAll(",","")));
 if(amounts.length){
  const currency=row.market==="IN"&&row.currency==="INR"?"INR":row.market==="US"&&row.currency==="USD"?"USD":"";
  const raw=typeof row.price==="string"?row.price:"";
  if(!currency||row.offer_kind!=="product"||row.price_source!=="cuelinks_discount_price"||!(currency==="INR"?/^₹\d+(?:\.\d{1,2})?$/.test(raw):/^\$\d+(?:\.\d{1,2})?$/.test(raw))||amounts.some(x=>x!==Number(raw.slice(1)))||currency==="INR"&&/(?:\$|\bUSD\b)/i.test(title)||currency==="USD"&&/\b(?:INR|Rs\.?)\b/i.test(title)||/\b(?:starting|from|above|under|worth|save|orders?|minimum|spend)\b/i.test(title))return false;
 }
 return true;
}
function pinRows(data,site,identity,now){
 if(!Array.isArray(data))return [];
 // Reuse the exact existing Pages visible-offer gate (canonical details/sitemap).
 const paths=renderStorefront(data,site,new URLSearchParams(),identity,{},now,{sitemap:true})||[];
 const detailPaths=new Set(paths.filter(x=>x.startsWith("/deal/")));
 const seenIds=new Set(),seenProducts=new Set(),seenTitles=new Set(),result=[];
 // Native import may take up to 24 hours; leave a date-only margin for uncertain time zone.
 const safeThrough=new Date(now+2*PIN_DAY).toISOString().slice(0,10);
 for(const row of data.slice(0,100).reverse()){
  if(!publicOfferAllowed(row,now)||!detailPaths.has("/deal/"+row.id)||row.end_date<safeThrough||
     row.pinterest_distribution_verified!==true||row.pinterest_permission!=="organic_pinterest"||row.pinterest_format!==row.offer_kind||
     typeof row.pinterest_product_key!=="string"||!/^[a-f0-9]{64}$/.test(row.pinterest_product_key)||
     identity&&JSON.stringify(row).toLowerCase().includes(identity.toLowerCase()))continue;
  const title=pinCardTitle(row.title),marketLabel=row.market==="IN"?"India":"United States";
  if(!title||!pinCanLayout(title)||!pinTitleMatchesEvidence(row,title))continue;
  const unique=row.market+"|"+title.toLowerCase(),product=row.market+"|"+row.pinterest_product_key;
  if(seenIds.has(row.id)||seenProducts.has(product)||seenTitles.has(unique))continue;
  seenIds.add(row.id);seenProducts.add(product);seenTitles.add(unique);
  result.push({id:row.id,title,marketLabel,category:row.category,endDate:row.end_date,created:Date.parse(row.source_offer_created_at)});
 }
 return result;
}
export function renderPinterestRSS(data,site,identity="",now=Date.now(),enabled=false){
 const rows=enabled?pinRows(data,site,identity,now).sort((a,b)=>b.created-a.created||a.id.localeCompare(b.id)).slice(0,PIN_MAX_ITEMS).reverse():[];
 // One genuinely existing editorial guide. Its permalink, GUID, date and first-party
 // static image never change between fetches, so a blank deal inventory won't block
 // the native feed connection. The deal gates remain unchanged.
 const guideTarget=site.origin+"/shopping-guide",guideImage=site.origin+"/pin-guide.png";
 const guide='<item><title>Before you checkout: a smart online shopping checklist</title><link>'+pinEsc(guideTarget)+'</link><guid isPermaLink="true">'+pinEsc(guideTarget)+'</guid><description>Five practical checks before buying: compare equivalent items, calculate final checkout cost, verify the seller and returns, read coupon conditions, and choose the correct market and currency. Read the full DLO Deals buyer guide. Editorial checklist, not a live deal; no purchase required.</description><category>Shopping guide</category><pubDate>Fri, 01 Jan 2027 10:25:00 GMT</pubDate><media:content url="'+pinEsc(guideImage)+'" medium="image" type="image/png" width="1000" height="1500" /></item>';
 const items=guide+rows.map(row=>{
  const target=site.origin+"/deal/"+row.id,image=site.origin+"/pin-card/"+row.id+".png";
  const description="#ad Affiliate offer: DLO Deals may earn a commission from eligible purchases. "+row.title+" | "+row.category+" | "+row.marketLabel+". Source end date: "+row.endDate+". Check the current merchant price, availability and terms on the DLO Deals page. No purchase is required.";
  return '<item><title>'+pinEsc(row.title)+'</title><link>'+pinEsc(target)+'</link><guid isPermaLink="true">'+pinEsc(target)+'</guid><description>'+pinEsc(description)+'</description><category>'+pinEsc(row.category)+'</category><pubDate>'+new Date(row.created).toUTCString()+'</pubDate><media:content url="'+pinEsc(image)+'" medium="image" type="image/png" width="'+PIN_WIDTH+'" height="'+PIN_HEIGHT+'" /></item>';
 }).join("");
 return '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>DLO Deals - verified shopping offers</title><link>'+pinEsc(site.origin+"/")+'</link><description>Original buyer guidance and independently verified shopping offer cards. Terms and availability may change.</description>'+items+'</channel></rss>';
}
export async function readPinterestPNG(id,data,site,identity="",now=Date.now(),enabled=false){
 if(!enabled)return null;
 const item=pinRows(data,site,identity,now).find(r=>r.id===id);
 return item?renderOriginalPinPNG(item):null;
}
