import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import worker,{runSharedTick} from "../worker.js";
import {commissionEvidenceFingerprint} from "../cuelinks-commission-policy.mjs";
import {signRelayHeaders} from "../source-relay.mjs";
import {facebookTermsFingerprint} from "../facebook-publisher.js";
const schema=readFileSync(new URL("../source-relay.sql",import.meta.url),"utf8")+readFileSync(new URL("../shared-deal-source.sql",import.meta.url),"utf8")+readFileSync(new URL("../facebook-receipts.sql",import.meta.url),"utf8")+readFileSync(new URL("../telegram-delivery-receipts.sql",import.meta.url),"utf8");
function setup(patch={}){
 const sql=new DatabaseSync(":memory:");sql.exec(schema);
 function raw(query,args,method){const ordered=[];const mapped=query.replace(/\?(\d+)/g,(_,n)=>{ordered.push(args[Number(n)-1]);return "?";});const st=sql.prepare(mapped),values=ordered.length?ordered:args;
  if(method==="first")return st.get(...values)??null;if(method==="all")return {success:true,results:st.all(...values)};const r=st.run(...values);return {success:true,meta:{changes:Number(r.changes)}};}
 const db={prepare:q=>({first:async()=>raw(q,[],"first"),bind:(...args)=>({run:async()=>raw(q,args,"run"),first:async()=>raw(q,args,"first"),all:async()=>raw(q,args,"all"),_run:()=>raw(q,args,"run")})}),batch:async stmts=>{sql.exec("BEGIN");try{const out=stmts.map(x=>x._run());sql.exec("COMMIT");return out;}catch(e){sql.exec("ROLLBACK");throw e;}}};
 const kv=new Map(),DEALS_KV={async get(k){return kv.get(k)??null;},async put(k,v){kv.set(k,v);}};
 const now=Date.now(),created=new Date(now-60000).toISOString(),updated=new Date(now-30000).toISOString(),today=new Date(now).toISOString().slice(0,10),end=new Date(now+86400000).toISOString().slice(0,10);
 const env={ENABLE_SHARED_DEAL_SOURCE:"1",DLO_SHARED_DB:db,TELEGRAM_DELIVERY_DB:db,DEALS_KV,PUBLIC_SITE_URL:"https://demo-shop.pages.dev",CUELINKS_WEBSITE_CHANNEL_ID:"900102",CUELINKS_TELEGRAM_CHANNEL_ID:"900101",CUELINKS_FACEBOOK_CHANNEL_ID:"900103",CHANNEL_ID:"@DemoDealsChannel",TELEGRAM_EXPECTED_CHAT_ID:"-1001234567890",TELEGRAM_PUBLISHER_MODE:"worker_coexist",TELEGRAM_COEXIST_SOURCE_SEPARATION_CONFIRMED:"1",TELEGRAM_AUTOMATION_START_AFTER:new Date(now-120000).toISOString(),BOT_TOKEN:"fixture-telegram-token",CUELINKS_API_KEY:"fixture-cue-key-000001",ENABLE_FACEBOOK_PUBLISHING:"1",FB_GRAPH_PAGE_ID:"998877665544",FB_APP_ID:"1122334455",FB_GRAPH_VERSION:"v27.0",FB_PAGE_MAPPING_VERIFIED:"1",FB_PAGE_ACCESS_TOKEN:"fixture-page-token-0001",FB_APP_ACCESS_TOKEN:"fixture-app-token-00001",FB_AUTOMATION_START_AFTER:new Date(now-120000).toISOString()};
 const merchant=patch.merchant||"https://jockey.in/item/42",campaign={id:1,name:"Jockey",domain:new URL(merchant).hostname,access_status:"approved",campaign_type:"CPS",social_media_publishers_allowed:true,deeplink_allowed:true,media:{allowed:["Deals","Telegram","Facebook"],disallowed:[]},platforms:{allowed:["Web"],disallowed:[]},countries:[{iso:"IN",id:252}],important_info_html:"Reviewed fixture",payout_categories:[],payout:"0.01",payout_type:"Per Sale",payout_currency:"INR"};
 const track=(cid,target=merchant)=>"https://linksredirect.com/?"+new URLSearchParams({cid:String(cid),url:target});
 const offer={id:999999,campaign_id:1,campaign_name:"Jockey",title:"Cotton shirt",description:"Cotton basics",terms:"Retailer terms",status:"live",offer_type:"deal",coupon_code:null,created_at:created,updated_at:updated,start_date:today,end_date:end,discount_price:299,percent_off:20,image_url:"https://images.example.com/item.jpg"};
 const available=[{official:{...offer,...patch.offer},merchant},...(patch.extraOffers||[]).map(x=>({official:{...offer,...x.offer},merchant:x.merchant}))];
 const channels={900102:{id:900102,source_url:"https://demo-shop.pages.dev/",category:"Deal & Coupon Website",status:"approved"},900101:{id:900101,source_url:"https://t.me/DemoDealsChannel",category:"Telegram",status:"approved"},900103:{id:900103,source_url:"https://www.facebook.com/profile.php?id=90010000000001",category:"Facebook",status:"approved"}};
 const calls=[],posts=[],facebookLinks=[],convertedLinks=[],detailCounts=new Map();
 const resp=(j,status=200)=>new Response(JSON.stringify(j),{status});
 function fixture(patch={}){
 return async (url,opts={})=>{
  const u=new URL(url),path=u.pathname;calls.push({host:u.hostname,path,method:opts.method||"GET",cid:u.searchParams.get("channel_id"),page:u.searchParams.get("page")});assert.equal(opts.redirect,"error");
  if(u.hostname==="developers.cuelinks.com"){
   if(path.includes("/channels/")){const cid=Number(path.split("/").at(-1));if(patch.cueRate===cid)return resp({},429);return resp({data:{...channels[cid],...(patch.channels?.[cid]||{})}});}
   if(path.endsWith("/offers")){const cid=Number(u.searchParams.get("channel_id"));assert.equal(cid,patch.sourceCid||900101);return patch.sourceRate?resp({},429):resp({data:available.map(x=>({...x.official,tracking_url:track(cid,x.merchant)})),...(patch.pageMeta?{meta:{next_page:patch.pageMeta(Number(u.searchParams.get("page")))}}:{})});}
   if(/\/offers\/\d+$/.test(path)){const oid=Number(path.split("/").at(-1)),cid=Number(u.searchParams.get("channel_id")),x=available.find(x=>x.official.id===oid);if(!x)return resp({},404);if(patch.offerRate===oid&&cid===900103)return resp({},429);const k=cid+":"+oid,n=(detailCounts.get(k)||0)+1;detailCounts.set(k,n);return resp({data:{...x.official,tracking_url:track(cid,x.merchant),...(patch.detail?.[cid]||{}),...(n>1&&cid===900103?(patch.secondDetail?.[oid]||{}):{})}});}
   if(path.endsWith("/campaigns/1"))return resp({data:campaign});
   if(path.endsWith("/links/convert")){const b=JSON.parse(opts.body);assert(available.some(x=>x.merchant===b.url));posts.push("conversion:"+b.channel_id);convertedLinks.push(b);return resp({data:{affiliated:true,original_url:b.url,tracking_url:track(b.channel_id,b.url),campaign:{id:1},...(patch.conversion?.[b.channel_id]||{}),...(patch.conversionByMerchant?.[b.url]||{})}});}
  }
  if(u.hostname==="api.telegram.org"){
   if(path.endsWith("/getMe"))return resp({ok:true,result:{id:123,is_bot:true}});
   if(path.endsWith("/getChat"))return resp({ok:true,result:{id:-1001234567890,type:"channel",username:"DemoDealsChannel"}});
   if(path.endsWith("/getChatMember"))return resp({ok:true,result:{user:{id:123},status:"administrator",can_post_messages:patch.tgPermission!==false}});
   if(path.endsWith("/sendPhoto")||path.endsWith("/sendMessage")){const b=JSON.parse(opts.body);assert.equal(b.reply_markup.inline_keyboard[0][0].url,track(900101));posts.push("telegram");return patch.tgUncertain?resp({ok:false},503):resp({ok:true,result:{message_id:883}});}
  }
  if(u.hostname==="graph.facebook.com"){
   if(path.endsWith("/debug_token"))return resp({data:{is_valid:true,type:"PAGE",app_id:env.FB_APP_ID,profile_id:env.FB_GRAPH_PAGE_ID,expires_at:0,data_access_expires_at:0,scopes:["pages_manage_posts","pages_read_engagement"]}});
   if(path.endsWith("/me"))return resp({id:env.FB_GRAPH_PAGE_ID,link:channels[900103].source_url});
   if(path.endsWith("/feed")){const b=new URLSearchParams(opts.body);assert(available.some(x=>track(900103,x.merchant)===b.get("link")));facebookLinks.push(b.get("link"));posts.push("facebook");return patch.fbUncertain?resp({},503):resp({id:env.FB_GRAPH_PAGE_ID+"_123456"});}
  }
  throw Error("unexpected network route");
 };
 }
 return {env,now,sql,kv,campaign,offer,track,calls,posts,facebookLinks,convertedLinks,fixture};
}
async function withFixture(patch,fn){const RealDate=globalThis.Date, real=RealDate.now(), fixed=Math.floor((real+19800000)/86400000)*86400000-19800000+10*3600000; globalThis.Date=class extends RealDate { constructor(...args){super(...(args.length?args:[fixed]));} static now(){return fixed;} }; const x=setup(patch),old=globalThis.fetch;Object.assign(x.campaign,patch.campaign||{});x.env.FB_REVIEWED_CAMPAIGNS_JSON=JSON.stringify({"1":{campaignId:1,organicFacebook:true,commissionEligible:true,formats:["deals"],reviewedAt:x.now-1000,fingerprint:await facebookTermsFingerprint(x.campaign)}});const reviews={};for(const [destination,cid] of [["website",900102],["telegram",900101],["facebook",900103]])reviews[destination+":999999"]={campaignId:1,termsVerified:true,reviewedAt:x.now-1000,fingerprint:await commissionEvidenceFingerprint(x.campaign,{...x.offer,...patch.offer,tracking_url:x.track(cid),...(patch.detail?.[cid]||{})})};x.env.DLO_COMMISSION_REVIEWS_JSON=JSON.stringify(reviews);globalThis.fetch=x.fixture(patch);try{await fn(x);}finally{globalThis.fetch=old;globalThis.Date=RealDate;x.sql.close();}}
test("shared scheduler fans out single source and three independent exact affiliate lanes; durable receipts prevent repeat",async()=>withFixture({},async x=>{
 let job;await worker.scheduled({},x.env,{waitUntil(p){job=p;}});await job;
 assert.deepEqual(x.posts.sort(),["conversion:900103","conversion:900103","conversion:900101","conversion:900102","facebook","telegram"].sort());
 assert.equal(x.calls.filter(c=>c.path.endsWith("/offers")).length,1);
 assert.equal(x.sql.prepare("SELECT COUNT(*) n FROM dlo_lane_jobs WHERE state='published'").get().n,3);
 assert.equal(x.sql.prepare("SELECT COUNT(*) n FROM facebook_publish_receipts").get().n,1);
 assert.equal(x.sql.prepare("SELECT COUNT(*) n FROM telegram_delivery_receipts").get().n,1);
 assert.equal(JSON.parse(x.kv.get("deals_list")).length,1);
 assert(x.calls.length<=50);
 const count=x.posts.length;await runSharedTick(x.env);assert.equal(x.posts.length,count);
}));
test("website and Facebook pending do not block Telegram; no pending-lane conversion",async()=>withFixture({channels:{900102:{status:"pending"},900103:{status:"pending"}}},async x=>{
 const r=await runSharedTick(x.env);assert.equal(r.lanes.find(y=>y.destination==="telegram").status,"published");assert.equal(r.lanes.find(y=>y.destination==="website").status,"channel_unverified");
 assert.deepEqual(x.posts,["conversion:900101","telegram"]);assert(!x.kv.has("deals_list"));
}));
test("Telegram denial does not block website or Facebook; shared Cuelinks 429 stops all later conversion",async()=>{
 await withFixture({tgPermission:false},async x=>{await runSharedTick(x.env);assert(x.posts.includes("conversion:900102"));assert(x.posts.includes("facebook"));assert(!x.posts.includes("telegram"));});
 await withFixture({cueRate:900102},async x=>{await runSharedTick(x.env);assert.equal(x.posts.length,0);});
});
test("shared mode missing database fails closed instead of falling back to legacy source",async()=>{
 const old=globalThis.fetch;let calls=0;globalThis.fetch=()=>{calls++;throw Error("network");};try{const r=await runSharedTick({ENABLE_SHARED_DEAL_SOURCE:"1"});assert.equal(r.source,"configuration_required");assert.equal(calls,0);}finally{globalThis.fetch=old;}
});

test("Telegram channel pending still allows exact Website-funded source and independent Website/FB output",async()=>withFixture({channels:{900101:{status:"pending"}},sourceCid:900102},async x=>{
 const r=await runSharedTick(x.env);assert.equal(r.source_destination,"website");assert.equal(r.source_scanned,1);assert.equal(r.source_normalized,1);assert.equal(r.source_checks[0].channel_proof.approval,"pending");
 assert.equal(x.calls.filter(c=>c.path.endsWith("/offers")).length,1);assert.equal(r.lanes.find(y=>y.destination==="telegram").status,"channel_unverified");
 assert.deepEqual(x.posts.sort(),["conversion:900103","conversion:900103","conversion:900102","facebook"].sort());
}));
test("Telegram common-source 429 blocks fallback and all destination conversions",async()=>withFixture({cueRate:900101},async x=>{
 const r=await runSharedTick(x.env);assert.equal(r.source,"rate_limited");assert.equal(r.source_scanned,0);assert.equal(r.source_normalized,0);assert.equal(r.source_checks[0].http_status,429);assert.equal(x.calls.length,1);assert.equal(x.posts.length,0);
}));

test("ongoing opt-in uses exact current source revision and publishes price only with explicit item currency",async()=>{
 const real=Date.now(),fixed=Math.floor((real+19800000)/86400000)*86400000-19800000+10*3600000,older=new Date(fixed-36*86400000).toISOString(),updated=new Date(fixed-35*86400000).toISOString();
 const patch={offer:{created_at:older,updated_at:updated,currency:"INR",original_price:499,discount_price:299}};
 await withFixture(patch,async x=>{await runSharedTick(x.env);assert.equal(x.posts.length,0);});
 await withFixture(patch,async x=>{
  x.env.ENABLE_VALID_ONGOING_OFFERS="1";
  await runSharedTick(x.env);assert(x.posts.includes("telegram"));assert(x.posts.includes("facebook"));assert(x.posts.includes("conversion:900102"));
  const response=await worker.fetch(new Request("https://demo-shop.pages.dev/deals.json"),x.env);const rows=await response.json();assert.equal(rows.length,1);
  assert.equal(rows[0].market,"IN");assert.equal(rows[0].region,"India");assert.equal(rows[0].currency,"INR");assert.equal(rows[0].price,"₹299");assert.equal(rows[0].discount_price,299);assert.equal(rows[0].original_price,499);assert.equal(rows[0].offer_freshness,"ongoing");
  const count=x.posts.length;await runSharedTick(x.env);assert.equal(x.posts.length,count);
 });
});

test("missing commission evidence holds all three lanes before conversion or posting",async()=>withFixture({},async x=>{delete x.env.DLO_COMMISSION_REVIEWS_JSON;await runSharedTick(x.env);assert.equal(x.posts.length,0);assert.equal(x.sql.prepare("SELECT COUNT(*) n FROM facebook_publish_receipts").get().n,0);assert.equal(x.sql.prepare("SELECT COUNT(*) n FROM telegram_delivery_receipts").get().n,0);}));

test("positive commission does not bypass wrong tracking CID, campaign, merchant or affiliated=false",async()=>{
 for(const p of [{affiliated:false},{tracking_url:"https://linksredirect.com/?cid=900102&url=https%3A%2F%2Fjockey.in%2Fitem%2F42"},{campaign:{id:9}},{original_url:"https://jockey.in/item/99"}]){
  await withFixture({conversion:{900101:p}},async x=>{await runSharedTick(x.env);assert(!x.posts.includes("telegram"));assert.equal(x.sql.prepare("SELECT COUNT(*) n FROM telegram_delivery_receipts").get().n,0);assert(x.posts.includes("facebook"));});
 }
});
test("zero payout holds all lanes even with exact reviewed terms and proper access",async()=>withFixture({campaign:{payout:"0"}},async x=>{await runSharedTick(x.env);assert.equal(x.posts.length,0);}));
test("uncertain Telegram send is durable and never repeated on next tick",async()=>withFixture({tgUncertain:true},async x=>{
 await runSharedTick(x.env);assert.equal(x.posts.filter(p=>p==="telegram").length,1);assert.equal(x.sql.prepare("SELECT COUNT(*) n FROM telegram_delivery_receipts").get().n,1);
 await runSharedTick(x.env);assert.equal(x.posts.filter(p=>p==="telegram").length,1);
}));
test("revoked review immediately strips existing website CTA, no raw history deletion",async()=>withFixture({},async x=>{
 await runSharedTick(x.env);const saved=x.kv.get("deals_list");assert.equal(JSON.parse(saved).length,1);
 delete x.env.DLO_COMMISSION_REVIEWS_JSON;const response=await worker.fetch(new Request("https://demo-shop.pages.dev/deals.json"),x.env);assert.deepEqual(await response.json(),[]);assert.equal(x.kv.get("deals_list"),saved);
}));
test("Facebook outside five-minute slot has no Graph request, while other lanes remain independent",async()=>withFixture({},async x=>{
 Date.now=()=>x.now+6*60000;await runSharedTick(x.env);assert(!x.posts.includes("facebook"));assert(!x.calls.some(c=>c.host==="graph.facebook.com"));assert(x.posts.includes("telegram"));
}));

test("approved general social media + explicit deal format accepts unqualified automatic CPS evidence",async()=>withFixture({campaign:{important_info_html:"",media:{allowed:["Deals","Social Media"],disallowed:[]}},offer:{terms:null}},async x=>{
 delete x.env.DLO_COMMISSION_REVIEWS_JSON;delete x.env.FB_REVIEWED_CAMPAIGNS_JSON;await runSharedTick(x.env);assert(x.posts.includes("telegram"));assert(x.posts.includes("facebook"));
}));
test("explicit social/API restrictions override a general social permission",async()=>withFixture({campaign:{important_info_html:"",media:{allowed:["Deals","Social Media"],disallowed:["API Traffic"]}},offer:{terms:null}},async x=>{
 delete x.env.DLO_COMMISSION_REVIEWS_JSON;await runSharedTick(x.env);assert(!x.posts.includes("telegram"));assert(!x.posts.includes("facebook"));
}));

test("missing or malformed denied arrays and API restriction variants fail closed",async()=>{
 for(const patch of [{media:{allowed:["Deals","Telegram","Facebook"]}},{media:{allowed:["Deals","Social Media"],disallowed:["API Integration"]}},{platforms:{allowed:["Web"],disallowed:[null]}}]){
  await withFixture({campaign:patch},async x=>{await runSharedTick(x.env);assert(!x.posts.includes("telegram"));assert(!x.posts.includes("facebook"));assert(!x.posts.includes("conversion:900102"));});
 }
});

test("cursor traverses durable pages and wraps after last; same offer cannot repost",async()=>withFixture({pageMeta:p=>p<4?p+1:null},async x=>{
 for(let p=1;p<=4;p++){await runSharedTick(x.env);assert.equal(x.sql.prepare("SELECT page FROM dlo_source_cursor WHERE id=1").get().page,p<4?p+1:1);}
 assert.deepEqual(x.calls.filter(c=>c.path.endsWith("/offers")).map(c=>c.page),["1","2","3","4"]);
 assert.equal(x.posts.filter(p=>p==="telegram").length,1);
}));
test("source rate limit leaves cursor untouched",async()=>withFixture({sourceRate:true},async x=>{
 x.sql.prepare("UPDATE dlo_source_cursor SET page=4 WHERE id=1").run();const r=await runSharedTick(x.env);
 assert.equal(r.source,"rate_limited");assert.equal(x.sql.prepare("SELECT page FROM dlo_source_cursor WHERE id=1").get().page,4);assert.equal(x.posts.length,0);
}));
test("unlisted public merchant accepted only by fresh matching campaign domain, never tracking wrapper or unverified host",async()=>{
 await withFixture({merchant:"https://new-retailer.com/item/42"},async x=>{await runSharedTick(x.env);assert(x.posts.includes("telegram"));assert(x.posts.includes("facebook"));assert(x.posts.includes("conversion:900102"));});
 await withFixture({merchant:"https://new-retailer.com/item/42",campaign:{domain:"other-retailer.com"}},async x=>{await runSharedTick(x.env);assert.equal(x.posts.length,0);});
});
test("older queued source is freshly checked per destination before reserve even outside current feed page",async()=>withFixture({},async x=>{
 delete x.env.DLO_COMMISSION_REVIEWS_JSON;x.env.ENABLE_FACEBOOK_PUBLISHING="0";await runSharedTick(x.env);x.env.ENABLE_FACEBOOK_PUBLISHING="1";assert.equal(x.posts.length,0);
 x.sql.prepare("UPDATE dlo_source_offers SET checked_ms=?").run(x.now-60*60000);
 x.sql.prepare("UPDATE dlo_lane_jobs SET next_attempt_ms=0").run();
 const reviews={};for(const [destination,cid] of [["website",900102],["telegram",900101],["facebook",900103]])reviews[destination+":999999"]={campaignId:1,termsVerified:true,reviewedAt:x.now-1000,fingerprint:await commissionEvidenceFingerprint(x.campaign,{...x.offer,tracking_url:x.track(cid)})};x.env.DLO_COMMISSION_REVIEWS_JSON=JSON.stringify(reviews);
 // Skip source scan to prove queue isn't dependent on latest feed page.
 x.sql.prepare("INSERT INTO dlo_lane_health(destination,next_attempt_ms,failures,reason) VALUES('source',?,1,'source_unavailable')").run(x.now+60000);
 await runSharedTick(x.env);assert(x.posts.includes("telegram"));assert(x.posts.includes("facebook"));assert(x.posts.includes("conversion:900102"));
}));

function rankingFixture(extra={}){
 return {campaign:{important_info_html:""},offer:{terms:null,currency:"INR",original_price:1000,discount_price:100,percent_off:90},
 extraOffers:[
  {merchant:"https://jockey.in/item/coupon",offer:{id:999991,title:"Storewide coupon",terms:null,offer_type:"coupon",coupon_code:"SAVE10"}},
  {merchant:"https://jockey.in/item/low",offer:{id:999992,title:"Linen shirt",terms:null,currency:"INR",original_price:1000,discount_price:900,percent_off:10}},
  {merchant:"https://jockey.in/item/best",offer:{id:999993,title:"Blue shirt",terms:null,currency:"INR",original_price:1000,discount_price:500,percent_off:50}},
  {merchant:"https://jockey.in/item/mid",offer:{id:999994,title:"White shirt",terms:null,currency:"INR",original_price:1000,discount_price:800,percent_off:20}}
 ],...extra};
}
function onlyFacebook(x){x.env.CUELINKS_WEBSITE_CHANNEL_ID="";x.env.TELEGRAM_PUBLISHER_MODE="";delete x.env.DLO_COMMISSION_REVIEWS_JSON;delete x.env.FB_REVIEWED_CAMPAIGNS_JSON;}
test("Facebook ranks only the bounded three verified physical items; coupon and fourth candidate never convert",async()=>withFixture(rankingFixture(),async x=>{
 onlyFacebook(x);const r=await runSharedTick(x.env);assert.equal(r.lanes.find(z=>z.destination==="facebook").ranking_mode,"customer_value");
 assert.equal(r.lanes.find(z=>z.destination==="facebook").ranking_candidates,3);
 assert.deepEqual(x.facebookLinks,[x.track(900103,"https://jockey.in/item/best")]);
 assert.deepEqual(x.convertedLinks.map(v=>v.url),["https://jockey.in/item/low","https://jockey.in/item/best","https://jockey.in/item/mid","https://jockey.in/item/best"]);
 assert.equal(x.sql.prepare("SELECT COUNT(*) n FROM facebook_publish_receipts").get().n,1);
 assert(x.calls.length<=30);await runSharedTick(x.env);assert.equal(x.facebookLinks.length,1);assert.equal(x.convertedLinks.length,4);
}));
test("unaffiliated higher value cannot rank; one next-best genuine product only",async()=>withFixture(rankingFixture({conversionByMerchant:{"https://jockey.in/item/best":{affiliated:false}}}),async x=>{
 onlyFacebook(x);const r=await runSharedTick(x.env);assert.equal(r.lanes.find(z=>z.destination==="facebook").ranking_candidates,2);
 assert.deepEqual(x.facebookLinks,[x.track(900103,"https://jockey.in/item/mid")]);assert.equal(x.sql.prepare("SELECT COUNT(*) n FROM facebook_publish_receipts").get().n,1);
}));
test("pending Facebook ownership stops bounded ranking before any conversion or Graph call",async()=>withFixture(rankingFixture({channels:{900103:{status:"pending"}}}),async x=>{
 onlyFacebook(x);await runSharedTick(x.env);assert.equal(x.convertedLinks.length,0);assert.equal(x.facebookLinks.length,0);assert(!x.calls.some(c=>c.host==="graph.facebook.com"));
 assert.equal(x.calls.filter(c=>c.path.endsWith("/channels/900103")).length,1);
}));
test("ranking rate limit aborts entire slot without posting already verified candidate",async()=>withFixture(rankingFixture({offerRate:999993}),async x=>{
 onlyFacebook(x);const r=await runSharedTick(x.env);assert.equal(r.lanes.find(z=>z.destination==="facebook").status,"rate_limited");assert.equal(x.convertedLinks.length,1);assert.equal(x.facebookLinks.length,0);assert(!x.calls.some(c=>c.host==="graph.facebook.com"));
}));
test("winner current detail changes before final publisher; no fallback post, no reservation",async()=>withFixture(rankingFixture({secondDetail:{999993:{terms:"Selected products only"}}}),async x=>{
 onlyFacebook(x);await runSharedTick(x.env);assert.equal(x.facebookLinks.length,0);assert.equal(x.sql.prepare("SELECT COUNT(*) n FROM facebook_publish_receipts").get().n,0);assert.equal(x.convertedLinks.length,3);
}));
test("uncertain winner quarantines and cannot attempt another ranked item or repeat same slot",async()=>withFixture(rankingFixture({fbUncertain:true}),async x=>{
 onlyFacebook(x);const r=await runSharedTick(x.env);assert.equal(r.lanes.find(z=>z.destination==="facebook").status,"uncertain");assert.equal(x.facebookLinks.length,1);assert.equal(x.sql.prepare("SELECT COUNT(*) n FROM facebook_publish_receipts WHERE state='uncertain'").get().n,1);
 await runSharedTick(x.env);assert.equal(x.facebookLinks.length,1);assert.equal(x.convertedLinks.length,4);
}));

// Actual signed HTTP intake -> D1 -> existing scheduled lanes, exclusively synthetic.
async function relayFixture(x,{destinations=["website","facebook"],patch={},fetched=x.now-1000,nonce="a".repeat(32)}={}){
 Object.assign(x.env,{ENABLE_DLO_SOURCE_RELAY:"1",ENABLE_DLO_RELAY_CONSUMERS:"1",ENABLE_DLO_RELAY_WEBSITE_PROOFS:"1",ENABLE_DLO_RELAY_FACEBOOK_PROOFS:"1",DLO_SOURCE_RELAY_SECRET:"c".repeat(64)});
 const channel=d=>({id:({website:900102,facebook:900103,telegram:900101})[d],source_url:({website:"https://demo-shop.pages.dev/",facebook:"https://www.facebook.com/profile.php?id=90010000000001",telegram:"https://t.me/DemoDealsChannel"})[d],category:({website:"Deal & Coupon Website",facebook:"Facebook Page",telegram:"Telegram"})[d],status:"approved"});
 const offer=d=>({...x.offer,tracking_url:x.track(channel(d).id)}),merchant="https://jockey.in/item/42";
 const b={version:1,source_destination:"telegram",source_channel:channel("telegram"),fetched_ms:fetched,candidates:[{offer:offer("telegram"),campaign:x.campaign,proofs:destinations.map(d=>({destination:d,channel:channel(d),offer:offer(d),conversion:{affiliated:true,original_url:merchant,tracking_url:x.track(channel(d).id),campaign:{id:1}}}))}]};
 if(patch.mutate)patch.mutate(b);
 const body=JSON.stringify(b),path="/internal/dlo/source",headers=await signRelayHeaders(x.env.DLO_SOURCE_RELAY_SECRET,path,body,x.now,nonce);
 return worker.fetch(new Request("https://fixture.workers.dev"+path,{method:"POST",body,headers}),x.env);
}
test("signed relay actual route -> scheduled independent Website and FB, no direct Cuelinks or Worker Telegram requests",async()=>withFixture({},async x=>{
 const response=await relayFixture(x);assert.equal(response.status,200);assert.deepEqual(await response.json(),{status:"accepted",candidates:1,proofs:2,held:0,retry:0});
 const r=await runSharedTick(x.env);assert.equal(r.source,"signed_relay_only");assert.equal(r.lanes.find(y=>y.destination==="website").status,"published");assert.equal(r.lanes.find(y=>y.destination==="facebook").status,"published");
 assert.deepEqual(x.posts,["facebook"]);assert.equal(x.facebookLinks[0],x.track(900103));assert.equal(x.calls.filter(c=>c.host==="developers.cuelinks.com"||c.host==="api.telegram.org").length,0);
 const rows=await (await worker.fetch(new Request("https://demo-shop.pages.dev/deals.json"),x.env)).json();assert.equal(rows.length,1);assert.equal(rows[0].url,x.track(900102));
 assert.equal(x.sql.prepare("SELECT COUNT(*) n FROM dlo_lane_jobs WHERE state='published'").get().n,2);
 assert.equal(x.sql.prepare("SELECT COUNT(*) n FROM facebook_publish_receipts").get().n,1);
 await runSharedTick(x.env);assert.deepEqual(x.posts,["facebook"]);
}));
test("missing FB proof does not hold website; missing website proof does not hold FB",async()=>{
 for(const d of ["website","facebook"])await withFixture({},async x=>{
  assert.equal((await relayFixture(x,{destinations:[d]})).status,200);
  const r=await runSharedTick(x.env);assert.equal(r.lanes.find(y=>y.destination===d).status,"published");
  assert.equal(r.lanes.find(y=>y.destination!==d&&y.destination!=="telegram").status,"no_current_proof");
  assert.equal(x.calls.filter(c=>c.host==="developers.cuelinks.com").length,0);
 });
});
test("expired or held signed proof never issues a post or public URL",async()=>{
 for(const mode of ["expired","hold"])await withFixture({},async x=>{
  assert.equal((await relayFixture(x)).status,200);
  if(mode==="expired")x.sql.prepare("UPDATE dlo_relay_proofs SET expires_ms=?").run(x.now-1);
  else x.sql.prepare("INSERT INTO dlo_relay_holds(destination,offer_id,campaign_id,merchant_key,updated_ms,checked_ms,reason,retry_after_ms,expires_ms) SELECT destination,offer_id,campaign_id,merchant_key,updated_ms,checked_ms,'publisher_hold',?,? FROM dlo_relay_proofs").run(x.now+60000,x.now+60000);
  await runSharedTick(x.env);assert.equal(x.posts.length,0);assert(!x.kv.has("deals_list"));
 });
});
test("relay website KV record expires after original evidence window, not delivery time",async()=>withFixture({},async x=>{
 assert.equal((await relayFixture(x,{destinations:["website"]})).status,200);await runSharedTick(x.env);
 const record=JSON.parse(x.kv.get("deals_list"))[0];assert.equal(record.source_relay_expires_ms,x.now-1000+1800000);
 record.source_relay_expires_ms=x.now-1;x.kv.set("deals_list",JSON.stringify([record]));
 assert.deepEqual(await (await worker.fetch(new Request("https://demo-shop.pages.dev/deals.json"),x.env)).json(),[]);
}));
test("relay receipt write failure holds website and Facebook before external post",async()=>withFixture({},async x=>{
 assert.equal((await relayFixture(x)).status,200);
 x.sql.exec("CREATE TRIGGER reject_relay_website BEFORE UPDATE OF state ON dlo_lane_jobs WHEN NEW.state='reserved' BEGIN SELECT RAISE(ABORT,'fixture'); END; CREATE TRIGGER reject_relay_fb BEFORE INSERT ON facebook_publish_receipts BEGIN SELECT RAISE(ABORT,'fixture'); END;");
 await runSharedTick(x.env);assert.equal(x.posts.length,0);assert(!x.kv.has("deals_list"));
}));

test("new signed revision hides old website URL until bounded renewal; no second receipt or post",async()=>withFixture({},async x=>{
 assert.equal((await relayFixture(x,{destinations:["website"],fetched:x.now-1000})).status,200);await runSharedTick(x.env);
 const before=JSON.parse(x.kv.get("deals_list"))[0],ids=x.kv.get("posted_ids");
 assert.equal((await relayFixture(x,{destinations:["website"],fetched:x.now-500,nonce:"b".repeat(32)})).status,200);
 assert.deepEqual(await (await worker.fetch(new Request("https://demo-shop.pages.dev/deals.json"),x.env)).json(),[]);
 const r=await runSharedTick(x.env);assert.equal(r.lanes.find(y=>y.destination==="website").status,"refreshed");
 const after=JSON.parse(x.kv.get("deals_list"))[0];assert.equal(after.source_relay_expires_ms,before.source_relay_expires_ms+500);assert.equal(after.added_at,before.added_at);assert.equal(x.kv.get("posted_ids"),ids);
 assert.equal(x.sql.prepare("SELECT COUNT(*) n FROM dlo_lane_jobs WHERE destination='website' AND state='published'").get().n,1);
 assert.equal((await (await worker.fetch(new Request("https://demo-shop.pages.dev/deals.json"),x.env)).json()).length,1);
}));
test("fresh website listing immediately hides if current proof is held or storage becomes unavailable",async()=>withFixture({},async x=>{
 assert.equal((await relayFixture(x,{destinations:["website"]})).status,200);await runSharedTick(x.env);
 x.sql.prepare("INSERT INTO dlo_relay_holds(destination,offer_id,campaign_id,merchant_key,updated_ms,checked_ms,reason,retry_after_ms,expires_ms) SELECT destination,offer_id,campaign_id,merchant_key,updated_ms,checked_ms,'publisher_hold',?,? FROM dlo_relay_proofs").run(x.now+60000,x.now+60000);
 assert.deepEqual(await (await worker.fetch(new Request("https://demo-shop.pages.dev/deals.json"),x.env)).json(),[]);
 x.sql.exec("DROP TABLE dlo_relay_proofs");
 assert.deepEqual(await (await worker.fetch(new Request("https://demo-shop.pages.dev/deals.json"),x.env)).json(),[]);
}));
test("wrong destination CID is rejected before either relay lane or Graph",async()=>withFixture({},async x=>{
 const response=await relayFixture(x,{patch:{mutate:b=>{b.candidates[0].proofs[1].conversion.tracking_url=x.track(900102);}}});
 assert.equal(response.status,400);await runSharedTick(x.env);assert.equal(x.posts.length,0);assert(!x.kv.has("deals_list"));
}));
test("relay consumer enablement fails closed without intake flag, no fallback to direct provider",async()=>withFixture({},async x=>{
 x.env.ENABLE_DLO_RELAY_CONSUMERS="1";delete x.env.ENABLE_DLO_SOURCE_RELAY;
 const r=await runSharedTick(x.env);assert.equal(r.source,"configuration_required");assert.equal(x.calls.length,0);
}));
test("Facebook proof revoked during Graph identity check cannot reserve or post",async()=>withFixture({},async x=>{
 assert.equal((await relayFixture(x,{destinations:["facebook"]})).status,200);
 const f=globalThis.fetch;globalThis.fetch=async(url,opts)=>{const response=await f(url,opts);if(new URL(url).pathname.endsWith("/me"))x.sql.prepare("UPDATE dlo_relay_proofs SET expires_ms=?").run(x.now-1);return response;};
 await runSharedTick(x.env);assert.equal(x.posts.length,0);assert.equal(x.sql.prepare("SELECT COUNT(*) n FROM facebook_publish_receipts").get().n,0);
}));

// Cross-repository contract: supply the exact checked-out sender directory.
// No network, secrets, shell checkout or runtime dependencies in this test.
test("actual paired GitHub sender HMAC and provider projection reach live Worker entry and independent scheduled consumers",{skip:!process.env.DLO_TEST_SENDER_DIR},async()=>withFixture({
 offer:{terms:"No restrictions",categories:[{id:1,name:"Fashion"}],currency:"INR"},campaign:{important_info_html:"<p>No restrictions</p>",payout_type:"CPS"}
},async x=>{
 const {createRequire}=await import("node:module"),{resolve}=await import("node:path");
 const {runSignedRelay}=createRequire(import.meta.url)(resolve(process.env.DLO_TEST_SENDER_DIR,"dlo-source-relay-sender.cjs"));
 Object.assign(x.env,{ENABLE_DLO_SOURCE_RELAY:"1",ENABLE_DLO_RELAY_CONSUMERS:"1",ENABLE_DLO_RELAY_WEBSITE_PROOFS:"1",ENABLE_DLO_RELAY_FACEBOOK_PROOFS:"1",DLO_SOURCE_RELAY_SECRET:"c".repeat(64)});
 const senderEnv={DLO_SOURCE_RELAY_ENABLED:"1",GITHUB_REPOSITORY:"demo-owner/demo-automation",GITHUB_REF:"refs/heads/main",GITHUB_EVENT_NAME:"schedule",DLO_SOURCE_RELAY_URL:"https://demo-source-worker.fixture.workers.dev/internal/dlo/source",DLO_SOURCE_RELAY_SECRET:x.env.DLO_SOURCE_RELAY_SECRET,CUELINKS_API_KEY:x.env.CUELINKS_API_KEY};
 const pointers=[],fetcher=async(url,opts)=>new URL(url).hostname==="demo-source-worker.fixture.workers.dev"?worker.fetch(new Request(url,opts),x.env):globalThis.fetch(url,opts);
 const report=await runSignedRelay(senderEnv,{fetcher,clock:()=>x.now,rotateSources:true,maxCalls:10,deadlineMs:20000,onCandidates:x=>pointers.push(...x)});
 assert.equal(report.relay,"accepted");assert.equal(report.accepted_proofs,2);assert.equal(pointers.length,1);assert.equal(x.calls.filter(c=>c.path.endsWith("/offers")).length,1);assert(report.calls<=10);
 const prior=x.calls.length;
 const r=await runSharedTick(x.env);assert.equal(r.lanes.find(y=>y.destination==="website").status,"published");assert.equal(r.lanes.find(y=>y.destination==="facebook").status,"published");
 assert.equal(x.calls.slice(prior).filter(c=>c.host==="developers.cuelinks.com"||c.host==="api.telegram.org").length,0);
 assert.deepEqual(x.posts,["conversion:900102","conversion:900103","facebook"]);
}));

test("official no-code sitewide sale and coupon without product image reach website, never FB physical or fabricated item price",async()=>{
 for(const kind of ["sale","coupon"])await withFixture({},async x=>{
  Object.assign(x.offer,{title:kind==="sale"?"20% storewide offer":"Use coupon at checkout",description:"Current retailer promotion",terms:"No restrictions",image_url:null,offer_type:kind==="sale"?"deal":"coupon",coupon_code:kind==="coupon"?"SAVE 10+":null,discount_price:199,categories:[{id:1,name:"Shopping"}]});
  Object.assign(x.campaign,{important_info_html:"<p>No restrictions</p>",payout_type:"CPS",media:{allowed:["Deals","Coupons","Telegram","Facebook"],disallowed:[]}});
  const res=await relayFixture(x);assert.equal(res.status,200);assert.deepEqual(await res.json(),{status:"accepted",candidates:1,proofs:1,held:1,retry:0});
  const r=await runSharedTick(x.env);assert.equal(r.lanes.find(y=>y.destination==="website").status,"published");assert.equal(x.posts.length,0);
  const rows=await (await worker.fetch(new Request("https://demo-shop.pages.dev/deals.json"),x.env)).json();assert.equal(rows.length,1);assert.equal(rows[0].offer_kind,kind);assert.equal(rows[0].category,kind==="sale"?"Sales":"Coupons");assert.equal(rows[0].price,"");
 });
});
test("unlisted official physical category maps to Other Deals, without fabricated image or price",async()=>withFixture({},async x=>{
 Object.assign(x.offer,{title:"Ceramic plant pot",description:"Planting container",terms:"No restrictions",categories:[{id:42,name:"Gardening"}],image_url:null,currency:null});
 Object.assign(x.campaign,{important_info_html:"<p>No restrictions</p>",payout_type:"CPS"});
 const res=await relayFixture(x,{destinations:["website"]});assert.equal(res.status,200);const r=await runSharedTick(x.env);assert.equal(r.lanes.find(y=>y.destination==="website").status,"published");
 const rows=await (await worker.fetch(new Request("https://demo-shop.pages.dev/deals.json"),x.env)).json();assert.equal(rows[0].category,"Other Deals");assert.equal(rows[0].offer_kind,"product");assert.equal(rows[0].price,"");assert.equal(rows[0].image_url,"");
}));
test("compatible rollback flag hides even fresh relay record, disables intake and scheduler, preserves receipts on stale record",async()=>withFixture({},async x=>{
 assert.equal((await relayFixture(x,{destinations:["website"]})).status,200);await runSharedTick(x.env);
 const before=x.sql.prepare("SELECT COUNT(*) n FROM dlo_lane_jobs WHERE state='published'").get().n;assert.equal(before,1);
 x.env.DLO_SAFE_ROLLBACK="1";
 assert.deepEqual(await (await worker.fetch(new Request("https://demo-shop.pages.dev/deals.json"),x.env)).json(),[]);
 const r=await runSharedTick(x.env);assert.equal(r.source,"rollback_hold");
 assert.equal((await relayFixture(x,{destinations:["website"],nonce:"b".repeat(32)})).status,404);
 const records=JSON.parse(x.kv.get("deals_list"));records[0].source_relay_expires_ms=x.now-1;x.kv.set("deals_list",JSON.stringify(records));
 assert.deepEqual(await (await worker.fetch(new Request("https://demo-shop.pages.dev/deals.json"),x.env)).json(),[]);
 assert.equal(x.sql.prepare("SELECT COUNT(*) n FROM dlo_lane_jobs WHERE state='published'").get().n,before);
}));
