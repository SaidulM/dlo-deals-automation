"use strict";
// Dormant GitHub -> Cloudflare signed relay collector. No Telegram, Meta, merchant
// requests, publication, receipt writes, workflow dispatch or dynamic credentials.
const {createHash,createHmac,randomBytes}=require("node:crypto");
const {positiveApplicable}=require("./cuelinks-primary-policy.cjs");
const {pagination}=require("./telegram-github-primary.cjs");
const API="https://developers.cuelinks.com/pub_api/v3",REPO="demo-owner/demo-automation",PATH="/internal/dlo/source",MAX_CALLS=18,MAX_CANDIDATES=4,PAGE_SIZE=100,MAX_BYTES=128*1024;
const TARGETS={telegram:{cid:900101,source:"https://t.me/DemoDealsChannel",categories:["telegram"]},website:{cid:900102,source:"https://demo-shop.pages.dev/",categories:["website","blog","website blog","deal coupon website","deal and coupon website"]},facebook:{cid:900103,source:"https://www.facebook.com/profile.php?id=90010000000001",categories:["facebook","facebook page","social media"]}};
const ARCHIVE=new Set([990001,990002,990003,990004,990005,990006,990007,990008,990009,990010,990011,990012,990013,990014]);
const id=x=>Number.isSafeInteger(x)&&x>0,norm=x=>typeof x==="string"?x.toLowerCase().replace(/[^a-z0-9]+/g," ").trim():"",hostIs=(h,d)=>h===d||h.endsWith("."+d);
const exactDay=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const stamp=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(x)?Date.parse(x):NaN;
function secure(raw){try{if(typeof raw!=="string"||raw.length>3000||/[\x00-\x20\x7f\\]/.test(raw))return null;const u=new URL(raw);return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&/^[a-z0-9.-]+\.[a-z]{2,}$/.test(u.hostname)&&!u.hostname.endsWith(".")&&!/\.(?:local|internal|localhost|test|invalid|example|onion|home|lan)$/.test(u.hostname)?u:null;}catch{return null;}}
function merchant(raw){const u=secure(raw);return u&&!["clnk.in","linksredirect.com","cuelinks.com"].some(d=>hostIs(u.hostname,d))?u.href:null;}
function tracked(raw,d){const u=secure(raw),t=TARGETS[d];if(!u||!t||!["clnk.in","linksredirect.com"].some(h=>hostIs(u.hostname,h))||u.searchParams.getAll("cid").length!==1||u.searchParams.get("cid")!==String(t.cid)||u.searchParams.getAll("url").length!==1)return null;return merchant(u.searchParams.get("url"));}
function exactChannel(c,d){const t=TARGETS[d],u=secure(c?.source_url),e=secure(t?.source);if(!t||c?.id!==t.cid||!t.categories.includes(norm(c.category))||!u||u.hash)return false;
 if(d==="website")return u.origin===e.origin&&u.pathname==="/"&&!u.search;
 if(d==="telegram")return u.origin===e.origin&&!u.search&&u.pathname.toLowerCase().replace(/\/$/,"")===e.pathname.toLowerCase();
 return u.hostname.replace(/^www\./,"")==="facebook.com"&&u.pathname.replace(/\/$/,"")==="/profile.php"&&u.searchParams.getAll("id").length===1&&u.searchParams.get("id")===e.searchParams.get("id")&&[...u.searchParams.keys()].every(k=>k==="id");
}
function verifiedChannel(c,d){return exactChannel(c,d)&&c.status==="approved";}
function market(c,o){
 const countries=c?.countries;if(!Array.isArray(countries)||!countries.length||countries.some(x=>typeof x?.iso!=="string"||!/^[A-Z]{2}$/.test(x.iso)))return "";
 const a=[...new Set(countries.map(x=>x.iso))],e=[o.country_iso,o.country?.iso].filter(x=>x!=null&&x!=="");
 if(e.length&&!e.every(x=>typeof x==="string"&&x===e[0]&&/^[A-Z]{2}$/.test(x)))return "";
 const region=e.length?e[0]:a.length===1?a[0]:"";return ["IN","US"].includes(region)&&a.includes(region)?region:"";
}
function physical(o,m){
 const rows=o.categories;if(!Array.isArray(rows)||!rows.length||rows.length>24||rows.some(x=>!id(x?.id)||typeof x.name!=="string"||!x.name.trim()))return false;
 const names=rows.map(x=>norm(x.name)),category=/\b(?:beauty|cosmetics?|skin care|skincare|grooming|personal care|jewell?ery|electronics?|devices?|computers?|mobile phones?|home|living|decor|furniture|kitchen|fashion|clothing|apparel|accessories|footwear|shoes?|sports|fitness|health|nutrition|shopping)\b/i;
 if(!names.some(x=>category.test(x))&&!names.some(x=>x!=="shopping"&&x!=="other"&&x!=="deals"))return false;
 const title=norm(o.title);if(!title||title===norm(o.campaign_name)||names.includes(title)||/\b(?:sitewide|storewide|all orders|any order|first order|entire (?:range|collection|store)|all products|gift card|cashback|software|subscription|services?)\b/i.test(o.title))return false;
 const u=new URL(m),parts=u.pathname.split("/").filter(Boolean).map(x=>{try{return decodeURIComponent(x).toLowerCase();}catch{return "";}});
 if(!parts.length||parts.some(x=>/^(?:collections?|categories?|sale|offers?|deals?|coupons?|discounts?|search|cart|checkout|catalog|brands?)$/.test(x))&&!parts.some(x=>/^(?:products?|items?|p|dp|sku)$/.test(x)))return false;
 const specific=parts.some((x,i)=>/^(?:products?|items?|p|dp|sku)$/.test(x)&&i<parts.length-1)||[...u.searchParams.entries()].some(([k,v])=>/^(?:sku|pid|product_id|productid|item_id|itemid|variant)$/i.test(k)&&/^[A-Za-z0-9_-]{3,80}$/.test(v));
 const words=new Set(title.split(" ").filter(w=>w.length>=3&&/[a-z]/.test(w)&&!/^(?:the|and|for|with|off|sale|deal|buy|new|free|offer|upto|only|flat|save|discount|extra|limited|online|exclusive|order|shop)$/.test(w)));
 return words.size>=2&&(specific||norm(parts.at(-1)).split(" ").filter(w=>w.length>=3&&words.has(w)).length>=2);
}
function validOffer(o,d,now){
 if(!o||!id(o.id)||ARCHIVE.has(o.id)||!id(o.campaign_id)||o.status!=="live"||!["deal","coupon"].includes(o.offer_type)||!exactDay(o.start_date)||!exactDay(o.end_date)||o.start_date>o.end_date)return null;
 const day=new Date(now).toISOString().slice(0,10),created=stamp(o.created_at),updated=stamp(o.updated_at),m=tracked(o.tracking_url,d);
 if(!m||o.start_date>day||o.end_date<day||!Number.isFinite(created)||!Number.isFinite(updated)||created>updated||updated>now||typeof o.title!=="string"||!o.title.trim()||typeof o.campaign_name!=="string")return null;
 if(/\b(?:subscription|saas|online course|web hosting|ebook|crypto|loan|insurance|credit card|ai tool|gift card|adult toy|sex toy|porn|casino|gambling|tobacco|cigarette|digital voucher|gift voucher|software|streaming|membership)\b/i.test([o.title,o.description,o.terms].join(" ")))return null;
 if(o.offer_type==="coupon"&&!(typeof o.coupon_code==="string"&&/^[A-Za-z0-9](?:[A-Za-z0-9_.+% -]{0,78}[A-Za-z0-9_.+%-])?$/.test(o.coupon_code))||o.offer_type==="deal"&&o.coupon_code)return null;
 return m;
}
function family(c,o,m){const h=new URL(m).hostname,n=norm([c.name,c.campaign_name,o.campaign_name].join(" "));for(const x of ["amazon","flipkart","myntra","ajio","meesho"]){const ds=x==="amazon"?["amazon.in","amazon.com","amazon.co.uk","amazon.ca","amazon.de","amazon.ae","amazon.sg","amazon.com.au","amazon.fr","amazon.it","amazon.es","amazon.co.jp","amazon.com.br","amazon.com.mx"]:[x+".in",x+".com"];if(ds.some(d=>hostIs(h,d))||new RegExp("\\b"+x+"\\b").test(n))return x;}return "";}
function validCampaign(c,o,m){
 if(!c||c.id!==o.campaign_id||c.deeplink_allowed!==true||!market(c,o)||!positiveApplicable(c,o))return false;
 const domain=secure(String(c.domain||"").includes("://")?c.domain:"https://"+String(c.domain||""));if(!domain||!hostIs(new URL(m).hostname,domain.hostname.replace(/^www\./,"")))return false;
 const f=family(c,o,m);return !["ajio","meesho"].includes(f)&&(!f||c.access_status==="approved");
}
function permits(c,o,m,d){
 if(!validCampaign(c,o,m)||!["website","facebook"].includes(d))return false;
 const lists=[c.media?.allowed,c.media?.disallowed,c.platforms?.allowed,c.platforms?.disallowed];if(lists.some(x=>!Array.isArray(x)||!x.every(v=>typeof v==="string")))return false;
 const [a,b,p,pd]=lists.map(x=>x.map(norm)),formats=o.offer_type==="coupon"?["coupon","coupons"]:["deal","deals"],web=["web","mobile web","desktop web"];
 if(!a.some(x=>formats.includes(x))||b.some(x=>[...formats,"api traffic","all","all media"].includes(x))||!p.some(x=>web.includes(x))||pd.some(x=>[...web,"all"].includes(x)))return false;
 if(d==="website")return true;
 const fb=["facebook","facebook organic","organic facebook"];
 // FB keeps explicit media and current fine-print restrictions; receiver additionally
 // requires its own reviewed Meta/terms policy and existing daily cap.
 return o.offer_type==="deal"&&physical(o,m)&&c.social_media_publishers_allowed===true&&a.some(x=>fb.includes(x))&&!b.some(x=>[...fb,"social media","social networking"].includes(x));
}
const pick=(x,keys)=>Object.fromEntries(keys.filter(k=>x&&typeof x==="object"&&Object.hasOwn(x,k)).map(k=>[k,x[k]]));
const offerKeys=["id","campaign_id","campaign_name","title","description","terms","offer_type","coupon_code","categories","tracking_url","status","start_date","end_date","created_at","updated_at","discount_price","original_price","percent_off","currency","currency_code","country_iso","country","image_url","image"];
const campaignKeys=["id","name","campaign_name","domain","url","campaign_type","access_status","countries","categories","deeplink_allowed","social_media_publishers_allowed","media","platforms","payout_type","payout","payout_currency","payout_categories","important_info_html"];
function projectOffer(o){const p=pick(o,offerKeys);if(Array.isArray(p.categories))p.categories=p.categories.map(x=>pick(x,["id","name"]));if(p.country&&typeof p.country==="object")p.country=pick(p.country,["iso"]);return p;}
function projectCampaign(c){const p=pick(c,campaignKeys);for(const k of ["categories","countries"])if(Array.isArray(p[k]))p[k]=p[k].map(x=>pick(x,k==="countries"?["id","iso","name"]:["id","name"]));if(Array.isArray(p.payout_categories))p.payout_categories=p.payout_categories.map(x=>pick(x,["id","name","payout","payout_type","is_header","category_id"]));for(const k of ["media","platforms"])if(p[k]&&typeof p[k]==="object")p[k]=pick(p[k],["allowed","disallowed"]);return p;}
const projectChannel=c=>pick(c,["id","category","status","source_url"]);
function projectionEqual(a,b){const x=projectOffer(a),y=projectOffer(b);delete x.tracking_url;delete y.tracking_url;return JSON.stringify(x)===JSON.stringify(y);}
async function read(fetcher,url,options,max=2000000){try{const res=await fetcher(url,{...options,redirect:"error",signal:AbortSignal.timeout(5000)});if(!res.ok)return {status:res.status===429?"rate_limited":res.status===401||res.status===403?"auth_denied":res.status===404?"not_found":"unavailable"};if(Number(res.headers.get("content-length"))>max||!res.body)return {status:"unavailable"};const reader=res.body.getReader(),dec=new TextDecoder();let size=0,out="";try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();return {status:"unavailable"};}out+=dec.decode(value,{stream:true});}return {status:"ok",json:JSON.parse(out+dec.decode())};}finally{reader.releaseLock();}}catch{return {status:"unavailable"};}}
function cueApi(key,fetcher,deadline,maxCalls=MAX_CALLS){let calls=0,halt=false;return {get calls(){return calls;},get halted(){return halt;},async get(path,params={},body){if(halt||calls>=maxCalls||Date.now()>deadline)return {status:"budget_hold"};if(!/^\/(?:channels\/\d+|offers(?:\/\d+)?|campaigns\/\d+|links\/convert)$/.test(path)||!!body!==(path==="/links/convert"))return {status:"invalid_path"};calls++;const q=new URLSearchParams(params),r=await read(fetcher,API+path+(q.size?"?"+q:""),{method:body?"POST":"GET",headers:{Authorization:"Token "+key,Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});if(["rate_limited","auth_denied"].includes(r.status))halt=true;return r.status==="ok"?{status:"ok",data:r.json?.data,meta:r.json?.meta}:r;}};}
function validCursor(x){return x&&id(x.page)&&x.page<=100000&&Number.isSafeInteger(x.offset)&&x.offset>=0&&x.offset<PAGE_SIZE&&(x.source==null||Object.hasOwn(TARGETS,x.source));}
/** Returns PRIVATE projected envelope and continuation cursor; callers must not
 * log or place envelope in artifacts. No send occurs in this function. */
async function collectOfficialRelay({key,fetcher=fetch,cursor={page:1,offset:0},clock=Date.now,rotateSources=false,maxCalls=MAX_CALLS,deadlineMs=45000,maxCandidates=MAX_CANDIDATES}={}){
 const report={status:"configuration_hold",calls:0,source:null,scanned:0,candidates:0,proofs:{website:0,facebook:0},channel_status:{telegram:"not_checked",website:"not_checked",facebook:"not_checked"}};
 if(typeof key!=="string"||!key.trim()||!validCursor(cursor))return {report,envelope:null,nextCursor:cursor};
 if(!Number.isSafeInteger(maxCandidates)||maxCandidates<1||maxCandidates>MAX_CANDIDATES||!Number.isSafeInteger(maxCalls)||maxCalls<5||maxCalls>MAX_CALLS||!Number.isSafeInteger(deadlineMs)||deadlineMs<1000||deadlineMs>45000)return {report,envelope:null,nextCursor:cursor};
 const now=clock(),deadline=Date.now()+deadlineMs,cue=cueApi(key,fetcher,deadline,maxCalls),channels={};
 for(const d of Object.keys(TARGETS)){const r=await cue.get("/channels/"+TARGETS[d].cid);report.channel_status[d]=r.status==="ok"?(verifiedChannel(r.data,d)?"approved":exactChannel(r.data,d)&&r.data.status==="pending"?"waiting_approval":"unverified"):r.status;if(verifiedChannel(r.data,d))channels[d]=projectChannel(r.data);if(cue.halted)break;}
 const approved=Object.keys(TARGETS).filter(d=>channels[d]),rotate=rotateSources||cursor.source!=null;
 const selected=rotate&&approved.includes(cursor.source)?cursor.source:approved[0];report.source=selected||null;report.calls=cue.calls;
 if(cue.halted||!selected){report.status=cue.halted?"provider_hold":"source_channel_hold";return {report,envelope:null,nextCursor:cursor};}
 const sourceChanged=rotate&&cursor.source!=null&&cursor.source!==selected,scanPage=sourceChanged?1:cursor.page,scanOffset=sourceChanged?0:cursor.offset;
 const day=new Date(now).toISOString().slice(0,10),list=await cue.get("/offers",{channel_id:String(TARGETS[selected].cid),valid_on:day,sort:"id",order:"asc",per_page:String(PAGE_SIZE),page:String(scanPage)});
 report.calls=cue.calls;if(list.status!=="ok"||!Array.isArray(list.data)||list.data.length>PAGE_SIZE){report.status=cue.halted?"provider_hold":"source_unavailable";return {report,envelope:null,nextCursor:cursor};}
 const nextPage=pagination(list.meta,scanPage,list.data.length);if(!nextPage){report.status="invalid_pagination";return {report,envelope:null,nextCursor:cursor};}
 const candidates=[],seen=new Set();let offset=Math.min(scanOffset,list.data.length);
 for(;offset<list.data.length&&candidates.length<maxCandidates&&!cue.halted&&cue.calls<maxCalls&&Date.now()<=deadline;offset++){
  const o=list.data[offset];report.scanned++;const m=validOffer(o,selected,clock());if(!m||seen.has(o.id))continue;seen.add(o.id);
  const cr=await cue.get("/campaigns/"+o.campaign_id,{currency:"INR"});if(cr.status!=="ok"){if(cue.halted)break;continue;}
  const c=cr.data;if(!validCampaign(c,o,m))continue;
  const item={offer:projectOffer(o),campaign:projectCampaign(c),proofs:[]};
  for(const d of ["website","facebook"]){
   if(cue.halted||cue.calls>=maxCalls-1||!channels[d]||!permits(c,o,m,d))continue;
   const detail=await cue.get("/offers/"+o.id,{channel_id:String(TARGETS[d].cid)});
   if(detail.status!=="ok"||validOffer(detail.data,d,clock())!==m||!projectionEqual(o,detail.data)||!permits(c,detail.data,m,d))continue;
   const conv=await cue.get("/links/convert",{},{url:m,shorten:false,subid:d,channel_id:TARGETS[d].cid,referral_url:TARGETS[d].source}),a=conv.data;
   if(conv.status!=="ok"||a?.affiliated!==true||a.campaign?.id!==o.campaign_id||merchant(a.original_url)!==m||tracked(a.tracking_url,d)!==m)continue;
   item.proofs.push({destination:d,channel:channels[d],offer:projectOffer(detail.data),conversion:{affiliated:true,original_url:a.original_url,tracking_url:a.tracking_url,campaign:{id:a.campaign.id}}});report.proofs[d]++;
  }
  candidates.push(item);
 }
 report.calls=cue.calls;report.candidates=candidates.length;report.status=cue.halted?"provider_hold":"collected";
 const completedPage=offset>=list.data.length,completedSweep=completedPage&&nextPage===1;
 const nextSource=rotate&&completedSweep?approved[(approved.indexOf(selected)+1)%approved.length]:selected;
 const nextCursor=completedPage?{page:nextPage,offset:0}:{page:scanPage,offset};if(rotate)nextCursor.source=nextSource;
 const envelope=candidates.length?{version:1,source_destination:selected,source_channel:channels[selected],fetched_ms:clock(),candidates}:null;
 return {report,envelope,nextCursor};
}
function relayUrl(raw){const u=secure(raw);return u&&u.origin==="https://demo-source-worker.fixture.workers.dev"&&u.pathname===PATH&&!u.search&&!u.hash?u.href:null;}
function signRelay(secret,body,now=Date.now(),nonce=randomBytes(16).toString("hex")){
 if(typeof secret!=="string"||!/^[a-f0-9]{64}$/.test(secret)||typeof body!=="string"||Buffer.byteLength(body)>MAX_BYTES||!Number.isSafeInteger(now)||!/^\d{13}$/.test(String(now))||!/^[a-f0-9]{32}$/.test(nonce))throw Error("relay configuration");
 const ts=String(now),digest=createHash("sha256").update(body,"utf8").digest("hex"),payload=["DLO-RELAY-V1","POST",PATH,ts,nonce,digest].join("\n"),signature=createHmac("sha256",Buffer.from(secret,"hex")).update(payload,"utf8").digest("hex");
 return {"Content-Type":"application/json","X-DLO-Timestamp":ts,"X-DLO-Nonce":nonce,"X-DLO-Signature":signature};
}
/** No CLI or schedule in this draft. Integrator invokes independent existing natural
 * job step; never logs raw provider evidence, token, link, HMAC or request body. */
async function runSignedRelay(env,{fetcher=fetch,cursor={page:1,offset:0},clock=Date.now,rotateSources=false,maxCalls=MAX_CALLS,deadlineMs=45000,maxCandidates=MAX_CANDIDATES,onCandidates=()=>{}}={}){
 const url=relayUrl(env.DLO_SOURCE_RELAY_URL),secret=env.DLO_SOURCE_RELAY_SECRET;
 if(env.DLO_SOURCE_RELAY_ENABLED!=="1"||env.GITHUB_REPOSITORY!==REPO||env.GITHUB_REF!=="refs/heads/main"||env.GITHUB_EVENT_NAME!=="schedule"||!url||typeof secret!=="string"||!/^[a-f0-9]{64}$/.test(secret))return {status:"configuration_hold",nextCursor:cursor};
 const {report,envelope,nextCursor}=await collectOfficialRelay({key:env.CUELINKS_API_KEY,fetcher,cursor,clock,rotateSources,maxCalls,deadlineMs,maxCandidates});
 const scanCursor=report.status==="collected"?nextCursor:cursor;
 if(!envelope)return {...report,scanCursor,nextCursor:report.status==="collected"?nextCursor:cursor,relay:"not_sent"};
 // Private in-process pointer stream; only IDs, source revision and title digest.
 // Telegram still obtains independent exact destination detail, commission and conversion.
 await onCandidates(envelope.candidates.map(({offer:o})=>({offer_id:o.id,campaign_id:o.campaign_id,valid_until:o.end_date,source_created_ms:stamp(o.created_at),source_updated_ms:stamp(o.updated_at),source_title_hash:createHash("sha256").update(o.title).digest("hex")})));

 const body=JSON.stringify(envelope);if(Buffer.byteLength(body)>MAX_BYTES)return {...report,scanCursor,nextCursor:cursor,relay:"body_limit_hold"};
 let headers;try{headers=signRelay(secret,body,clock());}catch{return {...report,scanCursor,nextCursor:cursor,relay:"signing_hold"};}
 const r=await read(fetcher,url,{method:"POST",headers,body},4096);
 // Unknown/ambiguous relay result never advances cursor; next natural tick may
 // recollect (receiver nonce, source and proof upserts are duplicate-safe).
 const total=report.proofs.website+report.proofs.facebook,j=r.json;
 const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=total;
 // Old/partial/ambiguous response cannot discard pending evidence. Explicit
 // durable holds may advance: the existing full-feed sweep revisits them.
 const accepted=r.status==="ok"&&j?.status==="accepted"&&j.candidates===report.candidates&&count(j.proofs)&&count(j.held)&&count(j.retry)&&j.retry===0&&j.proofs+j.held===total;
 const advance=accepted&&report.status==="collected";
 return {...report,scanCursor,nextCursor:advance?nextCursor:cursor,relay:accepted?(j.held?"accepted_with_holds":"accepted"):"held_or_uncertain",accepted_candidates:accepted?j.candidates:0,accepted_proofs:accepted?j.proofs:0,held_proofs:accepted?j.held:0};
}
module.exports={collectOfficialRelay,runSignedRelay,signRelay,verifiedChannel,validOffer,validCampaign,permits};
