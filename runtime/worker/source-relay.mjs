// Dormant signed server-to-server relay. Do not mount until owner-approved integration.
// No provider calls, publication, conversion, dynamic SQL or arbitrary endpoint access.
import {TARGETS,normalizeOffer,exactOwnedChannel,channelProof,resolveOfferMarket,campaignDomainMatches,proofForDestination,ingestSource} from "./shared-deal-source.mjs";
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
export async function signRelayHeaders(secret,path,body,now=Date.now(),nonce=hex(crypto.getRandomValues(new Uint8Array(16)))){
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
export async function authenticateRelayRequest(request,{path,secret,db,now=Date.now()}={}){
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
export async function handleSourceRelay(request,{enabled=false,secret,db,normalizeOptions,commissionEligible,permits,deliveryPolicy,allowOngoing=false,activationFor=()=>Date.parse("2027-01-01T00:00:00Z"),now=Date.now()}={}){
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
export async function loadRelayProof(db,destination,source,{normalizeMerchant,commissionEligible,permits,deliveryPolicy,allowOngoing=false,activation=Date.parse("2027-01-01T00:00:00Z"),now=Date.now()}={}){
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
