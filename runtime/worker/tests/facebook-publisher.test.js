import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {commissionEvidenceFingerprint} from "../cuelinks-commission-policy.mjs";
import {runFacebookPublisher,facebookTermsFingerprint,FB_SOURCE_URL,FB_CUE_CHANNEL_ID} from "../facebook-publisher.js";
import {createFacebookReceiptStore} from "../facebook-receipts.js";
const now=Date.parse("2027-01-05T13:30:00Z");
const candidate={offerId:987654,campaignId:1001,kind:"deal",createdAt:"2027-01-05T11:00:00Z",merchantUrl:"https://croma.com/item?sku=1"};
const track=(url=candidate.merchantUrl,cid=FB_CUE_CHANNEL_ID)=>"https://linksredirect.com/?"+new URLSearchParams({cid:String(cid),url});
const campaign={id:1001,name:"Fixture merchant",domain:"croma.com",countries:[{iso:"IN"}],access_status:"approved",campaign_type:"CPS",social_media_publishers_allowed:true,deeplink_allowed:true,updated_at:"2027-01-03T10:00:00Z",media:{allowed:["Deals","Facebook"],disallowed:[]},platforms:{allowed:["Web"],disallowed:[]},important_info_html:"<p>Organic Facebook may be used with this deal.</p>",payout_categories:[],payout:"0.01",payout_type:"Per Sale",payout_currency:"INR"};
const source={id:candidate.offerId,campaign_id:1001,title:"Test fixture: cookware",tracking_url:track(),created_at:candidate.createdAt,start_date:"2027-01-05",end_date:"2027-01-06",status:"live",offer_type:"deal",coupon_code:null};
const cfg={commissionReviews:{"facebook:987654":{campaignId:1001,termsVerified:true,reviewedAt:now,fingerprint:await commissionEvidenceFingerprint(campaign,source)}},enabled:true,channelId:FB_CUE_CHANNEL_ID,sourceUrl:FB_SOURCE_URL,graphPageId:"998877665544",appId:"1122334455",graphVersion:"v27.0",pageMappingVerified:true,enabledAfter:"2027-01-04T11:00:00Z",cueKey:"fixture-api-key-00001",pageToken:"fixture-page-token-0001",appToken:"fixture-app-token-00001",reviewedCampaigns:{"1001":{campaignId:1001,organicFacebook:true,commissionEligible:true,formats:["deals"],reviewedAt:now-FB_DAY(),fingerprint:await facebookTermsFingerprint(campaign)}}};
function FB_DAY(){return 86400000;}
const dbSchema=readFileSync(new URL("../facebook-receipts.sql",import.meta.url),"utf8");
function setup(patch={}){
 const db=new DatabaseSync(":memory:");db.exec(dbSchema);
 const exec=(sql,args)=>{const ordered=[];const mapped=sql.replace(/\?(\d+)/g,(_,n)=>{ordered.push(args[Number(n)-1]);return "?";});const r=db.prepare(mapped).run(...ordered);return {success:true,meta:{changes:r.changes}};};
 const d1={prepare:sql=>({bind:(...args)=>({run:async()=>exec(sql,args),_run:()=>exec(sql,args)})}),batch:async stmts=>{db.exec("BEGIN");try{const rs=stmts.map(s=>s._run());db.exec("COMMIT");return rs;}catch(e){db.exec("ROLLBACK");throw e;}}};
 const store=createFacebookReceiptStore(d1,()=>now),calls=[],messages=[],expectedCandidate={...candidate,...patch.candidate};
 const channel={id:FB_CUE_CHANNEL_ID,source_url:FB_SOURCE_URL,category:"Facebook",status:"approved"};
 const debug={is_valid:true,type:"PAGE",app_id:cfg.appId,profile_id:cfg.graphPageId,expires_at:0,data_access_expires_at:0,scopes:["pages_manage_posts","pages_read_engagement"],granular_scopes:[{scope:"pages_manage_posts",target_ids:[cfg.graphPageId]}]};
 let feedCount=0;
 const resp=(j,status=200,headers={})=>new Response(JSON.stringify(j),{status,headers});
 const fetcher=async(url,init)=>{
  const u=new URL(url),path=u.pathname;calls.push({path,verb:init.method,host:u.hostname});
  assert.equal(init.redirect,"error");
  if(u.hostname==="developers.cuelinks.com"){
   assert.equal(init.headers.Authorization,"Token "+cfg.cueKey);
   if(path.endsWith("/channels/900103"))return patch.channelHttp||resp({data:{...channel,...patch.channel}});
   if(path.endsWith("/offers/"+expectedCandidate.offerId)){
    assert.equal(u.searchParams.get("channel_id"),"900103");
    return resp({data:{...source,tracking_url:track(expectedCandidate.merchantUrl),...patch.offer}});
   }
   if(path.endsWith("/campaigns/1001")){assert.equal(u.searchParams.get("currency"),"INR");return resp({data:{...campaign,...patch.campaign}});}
   if(path.endsWith("/links/convert")){
    const body=JSON.parse(init.body);assert.deepEqual(body,{url:expectedCandidate.merchantUrl,channel_id:900103,shorten:false,referral_url:FB_SOURCE_URL});
    return resp({data:{affiliated:true,original_url:expectedCandidate.merchantUrl,tracking_url:track(expectedCandidate.merchantUrl),campaign:{id:1001},...patch.converted}});
   }
  }
  assert.equal(u.hostname,"graph.facebook.com");
  if(path.endsWith("/debug_token")){
   assert.equal(init.headers.Authorization,"Bearer "+cfg.appToken);assert.equal(u.searchParams.get("input_token"),cfg.pageToken);return resp({data:{...debug,...patch.debug}});
  }
  assert.equal(init.headers.Authorization,"Bearer "+cfg.pageToken);
  if(path.endsWith("/me"))return resp({id:cfg.graphPageId,name:"Fixture",link:FB_SOURCE_URL,...patch.me});
  if(path.endsWith("/"+cfg.graphPageId+"/feed")){
   feedCount++;assert.equal(init.method,"POST");const body=new URLSearchParams(init.body);
   assert.equal(body.get("link"),track(expectedCandidate.merchantUrl));messages.push(body.get("message"));assert.match(body.get("message"),/Affiliate link: we may earn/);assert.match(body.get("message"),/Check current price, stock and terms/);
   if(patch.sendError)throw new Error(cfg.pageToken);
   return patch.sendHttp||resp({id:cfg.graphPageId+"_123456",...patch.send});
  }
  throw new Error("unexpected route");
 };
 return {store,calls,fetcher,db,messages,count:()=>feedCount,run:async(over={},candidateOverride={})=>{const c={...campaign,...patch.campaign},o={...source,tracking_url:track(expectedCandidate.merchantUrl),...patch.offer};const commissionReviews={["facebook:"+expectedCandidate.offerId]:{campaignId:c.id,termsVerified:true,reviewedAt:now,fingerprint:await commissionEvidenceFingerprint(c,o)}};return runFacebookPublisher({...expectedCandidate,...candidateOverride},{...cfg,commissionReviews,...over},store,fetcher,now)}};
}
test("default disabled or invalid mapping cannot request any API",async()=>{
 const s=setup();
 for(const over of [{enabled:false},{pageMappingVerified:false},{channelId:111},{sourceUrl:"https://evil.example/"},{pageToken:"short"}])assert.equal((await s.run(over)).status,"held");
 assert.equal(s.calls.length,0);
});
test("pending, rejected, wrong-owned channel or wrong source never reaches conversion or Meta",async()=>{
 for(const channel of [{status:"pending"},{status:"rejected"},{id:900101},{source_url:"https://t.me/other"},{category:"Telegram"}]){
 const s=setup({channel});const out=await s.run();assert.equal(out.reason,"owned_channel_not_approved");assert.equal(s.calls.length,1);assert.equal(s.count(),0);
 }
});
test("old, missing, mismatched, wrong CID or malformed merchant offer is held",async()=>{
 for(const offer of [{status:"expired"},{id:3},{campaign_id:3},{created_at:"2027-01-01T00:01:00Z"},{end_date:"2027-01-04"},{tracking_url:track(candidate.merchantUrl,900101)},{tracking_url:track("https://evil.example/item")},{title:"https://evil.example/"}]){
 const s=setup({offer});assert.equal((await s.run()).reason,"offer_not_current_or_attributed");assert.equal(s.count(),0);
 }
 const s=setup();assert.equal((await s.run({}, {offerId:990001})).reason,"source_hold");assert.equal(s.calls.length,0);
});
test("campaign grants must explicitly include organic Facebook and Deals and reviewed unchanged fine print",async()=>{
 for(const patch of [{media:{allowed:["Social Media","Deals"],disallowed:[]}},{media:{allowed:["Facebook"],disallowed:[]}},{media:{allowed:["Facebook","Deals"],disallowed:["Social Media"]}},{access_status:"pending"},{social_media_publishers_allowed:false},{deeplink_allowed:false},{domain:"other.example"},{important_info_html:"Facebook forbidden"},{campaign_type:"CPC"}]){
 const s=setup({campaign:patch});assert.equal((await s.run()).reason,"campaign_or_terms_not_approved");assert.equal(s.count(),0);
 }
 const s=setup();assert.equal((await s.run({reviewedCampaigns:{}})).reason,"campaign_or_terms_not_approved");
});
test("Meta Page identity and access token checked before conversion and publication",async()=>{
 for(const patch of [{debug:{type:"USER"}},{debug:{app_id:"123456"}},{debug:{is_valid:false}},{debug:{scopes:["pages_read_engagement"]}},{debug:{granular_scopes:[{scope:"pages_manage_posts",target_ids:["999999"]}]}},{debug:{expires_at:now/1000-100}},{me:{id:"999999"}},{me:{link:"https://facebook.com/another-page"}}]){
 const s=setup(patch);assert.equal((await s.run()).status,"held");assert.equal(s.count(),0);assert.ok(!s.calls.some(c=>c.path.endsWith("/links/convert")));
 }
});
test("affiliated=true and exact channel/CID/campaign/original URL required",async()=>{
 for(const converted of [{affiliated:false},{campaign:{id:9}},{original_url:"https://evil.example/"},{tracking_url:track(candidate.merchantUrl,900101)},{tracking_url:track()+"&cid=900103"},{tracking_url:"https://linksredirect.com.evil.example/?cid=900103&url="+encodeURIComponent(candidate.merchantUrl)},{tracking_url:track("https://evil.example/")} ]){
 const s=setup({converted});assert.equal((await s.run()).reason,"conversion_not_affiliated");assert.equal(s.count(),0);
 }
});
test("approved fixture posts once and records only an independent receipt",async()=>{
 const s=setup();const out=await s.run();assert.equal(out.status,"published");assert.equal(out.postId,cfg.graphPageId+"_123456");assert.equal(s.count(),1);
 assert.equal((await s.run()).status,"held");assert.equal(s.count(),1);
 const row=s.db.prepare("SELECT * FROM facebook_publish_receipts").get();assert.equal(row.state,"published");assert.equal(row.post_id,out.postId);assert.match(row.merchant_digest,/^[0-9a-f]{64}$/);
 assert.doesNotMatch(JSON.stringify(row),/fixture-api-key|fixture-page-token|croma\.com/);
});
test("parallel invocations never post duplicate; digest blocks later offer of the same merchant item",async()=>{
 const s=setup();const result=await Promise.all([s.run(),s.run()]);
 assert.equal(result.filter(x=>x.status==="published").length,1);assert.equal(s.count(),1);
 const lane=s.db.prepare("SELECT * FROM facebook_publish_lane").get().lane;
 const claim=await s.store.claim({lane,key:"other",now:now+2*3600000});assert.ok(claim);
 const digest=s.db.prepare("SELECT merchant_digest FROM facebook_publish_receipts").get().merchant_digest;
 assert.equal(await s.store.reserve({lane,key:"other",claim,merchantDigest:digest,now:now+2*3600000}),false);
});
test("read rate limit respects retry-after without POST or repeated calls",async()=>{
 const s=setup({channelHttp:new Response("{}",{status:429,headers:{"Retry-After":"7200"}})});const out=await s.run();assert.equal(out.reason,"upstream_rate_limited");assert.equal(out.retryAt,now+7200000);
 assert.equal(s.count(),0);assert.equal((await s.run()).status,"held");assert.equal(s.calls.length,1);
});
test("POST 429, timeout and invalid response are uncertain, quarantine indefinitely",async()=>{
 for(const patch of [{sendError:true},{sendHttp:new Response("{}",{status:429,headers:{"Retry-After":"864000"}})},{send:{id:"wrong"}},{sendHttp:new Response("{}",{status:500})}]){
 const s=setup(patch);const out=await s.run();assert.equal(out.status,"uncertain");assert.equal(s.count(),1);assert.doesNotMatch(JSON.stringify(out),/fixture-page-token/);
 assert.equal((await s.run()).status,"held");assert.equal(s.count(),1);
 const lane=s.db.prepare("SELECT * FROM facebook_publish_lane").get(),receipt=s.db.prepare("SELECT * FROM facebook_publish_receipts").get();
 assert.equal(lane.state,"quarantined");assert.equal(receipt.state,"uncertain");
 assert.equal(await s.store.claim({lane:lane.lane,key:"other",now:now+100*FB_DAY()}),null);
 }
});

test("coupon requires explicit Coupons permission in addition to Facebook and exact code",async()=>{
 const detail={...campaign,media:{allowed:["Coupons","Facebook"],disallowed:[]}};
 const reviewedCampaigns={"1001":{campaignId:1001,organicFacebook:true,commissionEligible:true,formats:["coupons"],reviewedAt:now-60000,fingerprint:await facebookTermsFingerprint(detail)}};
 const s=setup({campaign:detail,offer:{offer_type:"coupon",coupon_code:"SAVE10"}});
 assert.equal((await s.run({reviewedCampaigns},{kind:"coupon"})).status,"published");
 const s2=setup({offer:{offer_type:"coupon",coupon_code:"SAVE10"}});
 assert.equal((await s2.run({}, {kind:"coupon"})).reason,"campaign_or_terms_not_approved");
 const s3=setup({campaign:detail,offer:{offer_type:"coupon",coupon_code:"URL https://evil.example"}});
 assert.equal((await s3.run({reviewedCampaigns},{kind:"coupon"})).reason,"offer_not_current_or_attributed");
});
test("missing or failing receipt store cannot publish",async()=>{
 const s=setup();let called=0;
 const bad={claim:async()=>{throw Error("offline");},reserve:async()=>{called++;},finish:async()=>true};
 assert.equal((await runFacebookPublisher(candidate,cfg,bad,s.fetcher,now)).reason,"receipt_unavailable");
 assert.equal(s.calls.length,0);assert.equal(called,0);
 const reserveFails={...s.store,reserve:async()=>false};
 assert.equal((await runFacebookPublisher(candidate,cfg,reserveFails,s.fetcher,now)).reason,"duplicate_or_receipt_unavailable");
 assert.equal(s.count(),0);
});

test("restricted marketplaces cannot publish with open access even with exact reviewed terms",async()=>{
 for(const domain of ["amazon.in","flipkart.com","myntra.com","ajio.com","meesho.com"]){
  const c={...campaign,domain,name:domain.split(".")[0],access_status:"open"};
  const reviewedCampaigns={"1001":{campaignId:1001,organicFacebook:true,commissionEligible:true,formats:["deals"],reviewedAt:now-100000,fingerprint:await facebookTermsFingerprint(c)}};
  const s=setup({candidate:{merchantUrl:"https://www."+domain+"/product"},campaign:c});
  assert.equal((await s.run({reviewedCampaigns})).reason,"campaign_or_terms_not_approved",domain);assert.equal(s.count(),0);
 }
 for(const domain of ["amazon.in","flipkart.com","myntra.com","ajio.com","meesho.com"]){
  const c={...campaign,domain,name:domain.split(".")[0],access_status:"approved"};
  const reviewedCampaigns={"1001":{campaignId:1001,organicFacebook:true,commissionEligible:true,formats:["deals"],reviewedAt:now-100000,fingerprint:await facebookTermsFingerprint(c)}};
  const s=setup({candidate:{merchantUrl:"https://www."+domain+"/product"},campaign:c});
  const result=await s.run({reviewedCampaigns});
  assert.equal(result.status,["ajio.com","meesho.com"].includes(domain)?"held":"published",domain);
 }
});
test("unchanged current official fingerprint does not expire by time or unrelated API timestamp",async()=>{
 const reviewedCampaigns={"1001":{...cfg.reviewedCampaigns["1001"],reviewedAt:now-60*FB_DAY()}};
 const s=setup({campaign:{updated_at:"2027-01-05T11:59:00Z"}});
 assert.equal((await s.run({reviewedCampaigns})).status,"published");
 const s2=setup({campaign:{payout:0}});
 assert.equal((await s2.run({reviewedCampaigns})).reason,"commission_unverified");
});
test("nonpublic or unapproved merchant destinations and ambiguous source targets fail closed",async()=>{
 for(const url of ["https://127.0.0.1/","https://[::1]/","https://evil.local/","https://example.invalid/","https://croma.com.evil.com/","https://croma.com@evil.com/","https://croma.com:444/","https://croma.com./","https://cuelinks.com/","https://linksredirect.com/"]){
  const s=setup();assert.equal((await s.run({merchantHosts:"evil.local,example.invalid,127.0.0.1"},{merchantUrl:url})).reason,"source_hold",url);assert.equal(s.calls.length,0);
 }
 const s=setup({offer:{tracking_url:track()+"&url="+encodeURIComponent(candidate.merchantUrl)}});
 assert.equal((await s.run()).reason,"offer_not_current_or_attributed");
 const s2=setup({offer:{title:"Offer on evil.example"}});assert.equal((await s2.run()).reason,"offer_not_current_or_attributed");
});
test("official India product prices and explicit corroborated percent only; no guessed discounts",async()=>{
 const c={...campaign,countries:[{iso:"IN"}]};
 const reviewedCampaigns={"1001":{...cfg.reviewedCampaigns["1001"],fingerprint:await facebookTermsFingerprint(c)}};
 const s=setup({campaign:c,offer:{title:"Headphones",original_price:1000,discount_price:800,currency:"INR"}});
 assert.equal((await s.run({reviewedCampaigns})).status,"published");assert.match(s.messages[0],/Listed offer price: ₹800/);
 for(const offer of [{title:"Headphones starting from ₹499",discount_price:499},{title:"Headphones",original_price:100,discount_price:800},{title:"Minimum purchase headphones",discount_price:800},{title:"Headphones",discount_price:"800"}]){
  const x=setup({campaign:c,offer});assert.equal((await x.run({reviewedCampaigns})).status,"published");assert.doesNotMatch(x.messages[0],/Listed offer price/);
 }
 const x=setup({campaign:c,offer:{title:"Headphones up to 20% off",original_price:1000,discount_price:800,percent_off:20}});
 assert.equal((await x.run({reviewedCampaigns})).status,"published");assert.match(x.messages[0],/Advertised discount: up to 20% off/);assert.doesNotMatch(x.messages[0],/Listed offer price/);
 const y=setup({campaign:c,offer:{title:"Headphones 50% off",original_price:1000,discount_price:800,percent_off:50}});
 assert.equal((await y.run({reviewedCampaigns})).reason,"offer_not_current_or_attributed");assert.equal(y.count(),0);
 const mismatch=setup({campaign:c,offer:{title:"Headphones ₹499",original_price:1000,discount_price:800}});assert.equal((await mismatch.run({reviewedCampaigns})).reason,"offer_not_current_or_attributed");
 const z=setup({offer:{title:"Headphones",original_price:1000,discount_price:800}});
 assert.equal((await z.run()).status,"published");assert.doesNotMatch(z.messages[0],/Listed offer price/);
});

test("receipt digest matches the same product even when analytics query differs",async()=>{
 const a=setup({candidate:{merchantUrl:"https://croma.com/item?sku=1&utm_source=facebook&fbclid=abc&color=red"}});
 const b=setup({candidate:{merchantUrl:"https://croma.com/item?color=red&sku=1&utm_campaign=another"}});
 assert.equal((await a.run()).status,"published");assert.equal((await b.run()).status,"published");
 const digest=x=>x.db.prepare("SELECT merchant_digest FROM facebook_publish_receipts").get().merchant_digest;
 assert.equal(digest(a),digest(b));
});

test("Facebook geo hold precedes Graph and conversion, USD only with official item currency",async()=>{
 for(const countries of [[],[{iso:"GB"}],[{iso:"IN"},{iso:"US"}],[{id:252}]]){const c={...campaign,countries};const s=setup({campaign:c});const reviewedCampaigns={"1001":{...cfg.reviewedCampaigns["1001"],fingerprint:await facebookTermsFingerprint(c)}};assert.equal((await s.run({reviewedCampaigns})).status,"held");assert(!s.calls.some(x=>x.host==="graph.facebook.com"||x.path.endsWith("/links/convert")));}
 const c={...campaign,countries:[{iso:"US"}],payout_currency:"INR"};
 const reviewedCampaigns={"1001":{...cfg.reviewedCampaigns["1001"],fingerprint:await facebookTermsFingerprint(c)}};
 for(const [currency,hasPrice] of [["USD",true],["INR",false],[undefined,false]]){const s=setup({campaign:c,offer:{title:"Headphones",discount_price:29.99,currency}});assert.equal((await s.run({reviewedCampaigns})).status,"published");assert.match(s.messages[0],/Market: USA/);assert.equal(s.messages[0].includes("Listed offer price: $29.99"),hasPrice);assert.doesNotMatch(s.messages[0],/Listed offer price: ₹/);}
});

test("ongoing Facebook requires explicit opt-in, exact fresh revision and keeps archive hold",async()=>{
 const older="2027-01-01T08:00:00Z",updated="2027-01-05T09:00:00Z",revision={updatedMs:Date.parse(updated),validFrom:source.start_date,validUntil:source.end_date};
 const p={candidate:{createdAt:older,sourceRevision:revision},offer:{created_at:older,updated_at:updated}};
 const held=setup(p);assert.equal((await held.run()).reason,"offer_not_current_or_attributed");assert.equal(held.count(),0);
 const pass=setup(p);assert.equal((await pass.run({allowOngoing:true})).status,"published");assert.match(pass.messages[0],/Ongoing retailer offer/);
 const stale=setup({...p,candidate:{...p.candidate,sourceRevision:undefined}});assert.equal((await stale.run({allowOngoing:true})).reason,"offer_not_current_or_attributed");assert.equal(stale.count(),0);
 const archived=setup(p);assert.equal((await archived.run({allowOngoing:true},{offerId:990001})).reason,"source_hold");assert.equal(archived.count(),0);
});

test("no independent commission review halts before Graph or conversion",async()=>{const s=setup();assert.equal((await s.run({commissionReviews:{}})).reason,"commission_unverified");assert.equal(s.count(),0);assert.ok(!s.calls.some(c=>c.host==="graph.facebook.com"||c.path.endsWith("/links/convert")));});
