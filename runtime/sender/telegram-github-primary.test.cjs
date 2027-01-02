const test=require("node:test"),assert=require("node:assert/strict");
const {runPrimary,verifyFeed,makeGitStore,positiveApplicable,permitted,merchantKey,physicalProduct,pagination}=require("./telegram-github-primary.cjs");
const now=Date.parse("2027-01-02T12:00:00Z"),epoch="a".repeat(32),merchant="https://jockey.in/item/42",link="https://linksredirect.com/?cid=900101&url="+encodeURIComponent(merchant);
const env={DLO_TELEGRAM_GITHUB_PRIMARY:"1",DLO_CLOUDFLARE_TELEGRAM_DISARMED:"1",DLO_TELEGRAM_RECEIPT_SNAPSHOT_VERIFIED:"1",DLO_GITHUB_MINUTE_BUDGET_VERIFIED:"1",DLO_NATIVE_SOURCE_SEPARATION_CONFIRMED:"1",DLO_TELEGRAM_OWNERSHIP_EPOCH:epoch,GITHUB_REPOSITORY:"demo-owner/demo-automation",GITHUB_REF:"refs/heads/main",GITHUB_EVENT_NAME:"schedule",DLO_STATE_TOKEN:"fixture",BOT_TOKEN:"fixture",CUELINKS_API_KEY:"fixture",CHANNEL_ID:"@DemoDealsChannel"};
const state={version:1,epoch,activated_ms:now-3600000,snapshot:{verified:true,kind:"empty",verified_ms:now-3600001},receipts:[],blocked_offer_ids:[],blocked_merchant_keys:[]};
const offer={id:988,campaign_id:1,campaign_name:"Jockey",title:"Cotton shirt",description:"Plain cotton shirt",terms:"No restrictions",offer_type:"deal",coupon_code:null,status:"live",categories:[{id:1,name:"Fashion"}],created_at:"2027-01-02T11:30:00Z",updated_at:"2027-01-02T11:40:00Z",start_date:"2027-01-02",end_date:"2027-01-03",currency:"INR",original_price:499,discount_price:299,tracking_url:link};
const c={id:1,name:"Jockey",domain:"jockey.in",campaign_type:"CPS",access_status:"approved",deeplink_allowed:true,social_media_publishers_allowed:true,countries:[{iso:"IN"}],media:{allowed:["Social Media","Deals"],disallowed:[]},platforms:{allowed:["Web"],disallowed:[]},important_info_html:"<p>Organic promotions permitted.</p>",payout:"0.5",payout_type:"CPS",payout_categories:[]};
const clone=x=>JSON.parse(JSON.stringify(x));const resp=(j,status=200)=>new Response(JSON.stringify(j),{status});
function fixture(p={}){
 let saved=clone(p.state||state),revision=0;const calls=[],posts=[],store={load:async()=>({head:revision,state:clone(saved)}),reserve:async(snapshot,next)=>{calls.push("reserve");if(p.reserve===false||snapshot.head!==revision)return false;saved=clone(next);revision++;return true;}};
 const fetcher=async (u,o)=>{const x=new URL(u),path=x.pathname;calls.push(path);assert.equal(o.redirect,"error");
 if(p.integrated&&path.includes("/channels/")){
  if(p.providerLimit)return resp({},429);
  const cid=Number(path.split("/").at(-1)),channels={900101:{category:"Telegram",source_url:"https://t.me/DemoDealsChannel",status:"approved"},900102:{category:"Deal & Coupon Website",source_url:"https://demo-shop.pages.dev/",status:"pending"},900103:{category:"Facebook Page",source_url:"https://www.facebook.com/profile.php?id=90010000000001",status:"pending"}};
  return resp({data:{id:cid,...channels[cid]}});
 }
 if(p.integrated&&path==="/internal/dlo/source"){
  const body=JSON.parse(o.body);assert(body.candidates.length>=1);assert.equal(o.headers.Authorization,undefined);
  return p.relayFailure?resp({},503):resp({status:"accepted",candidates:body.candidates.length,proofs:0,held:0,retry:0});
 }
 if(path.endsWith("/offers"))return resp({data:p.rows||[{...offer,...p.offer}],meta:{page:Number(x.searchParams.get("page")),next_page:p.nextPage??null}});
 if(path.endsWith("/campaigns/1"))return resp({data:{...c,...p.campaign}});
 if(path.includes("/offers/")){const oid=Number(path.split("/").at(-1));if(p.detailHttp?.[oid])return p.detailHttp[oid];const row=(p.rows||[]).find(x=>x.id===oid)||{...offer,...p.offer};return resp({data:{...row,...p.detail}});}
 if(path.endsWith("/links/convert"))return resp({data:{affiliated:true,original_url:merchant,tracking_url:link,campaign:{id:1},...p.conversion}});
 if(path.endsWith("/sendMessage")){assert(saved.receipts.length>0);const b=JSON.parse(o.body);posts.push(b);return p.send||resp({ok:true,result:{message_id:1}});}
 throw Error("unexpected network request");};
 const go=(e={},at=now)=>runPrimary({...env,...e},{now:at,fetcher,store,verify:async()=>({ready:p.preflight!==false})});return {go,calls,posts,getState:()=>saved};
}
test("default off, worker not disarmed, snapshot or budget not verified and non-schedule cannot request or send",async()=>{for(const e of [{DLO_TELEGRAM_GITHUB_PRIMARY:""},{DLO_CLOUDFLARE_TELEGRAM_DISARMED:""},{DLO_TELEGRAM_RECEIPT_SNAPSHOT_VERIFIED:""},{DLO_GITHUB_MINUTE_BUDGET_VERIFIED:""},{DLO_NATIVE_SOURCE_SEPARATION_CONFIRMED:""},{GITHUB_EVENT_NAME:"workflow_dispatch"},{DLO_STATE_TOKEN:"",GITHUB_TOKEN:"fixture"}]){const f=fixture();assert.equal((await f.go(e)).status,"configuration_hold");assert.equal(f.calls.length,0);}});
test("own permitted current INR product reserves before exactly one send, no repeat in slot",async()=>{const f=fixture();assert.equal((await f.go()).sent,1);assert.equal(f.posts.length,1);assert.match(f.posts[0].text,/Original price: ₹499/);assert.match(f.posts[0].text,/Offer price: ₹299/);assert.equal(f.posts[0].reply_markup.inline_keyboard[0][0].url,link);assert(f.calls.indexOf("reserve")<f.calls.findIndex(x=>x.endsWith("/sendMessage")));assert.equal((await f.go()).status,"slot_already_attempted");assert.equal(f.posts.length,1);});
test("positive low CPS allowed; zero or unknown and ambiguous mixed rates not",()=>{assert(positiveApplicable(c,offer));for(const patch of [{payout:"0"},{payout:"unknown"},{campaign_type:"CPC"},{payout_categories:[{name:"Electronics",payout:"2",payout_type:"CPS"},{name:"Clothing",payout:"0",payout_type:"CPS"}]}])assert(!positiveApplicable({...c,...patch},offer));assert(!positiveApplicable({...c,payout_categories:[{name:"Clothing",payout:"0"}]},{...offer,categories:[{name:"Clothing"}]}));assert(positiveApplicable({...c,payout_categories:[{name:"Fashion",payout:"0.01",payout_type:"CPS",is_header:false}]},offer));});
test("broad approved social only where no specific restriction, current exact country and channel proof",async()=>{for(const p of [{preflight:false},{campaign:{social_media_publishers_allowed:false}},{campaign:{media:{allowed:["Social Media","Deals"],disallowed:["Telegram"]}}},{campaign:{important_info_html:"Telegram promotions are prohibited."}},{campaign:{important_info_html:"API traffic forbidden."}},{campaign:{countries:[{iso:"GB"}]}},{campaign:{countries:[{iso:"IN"},{iso:"US"}]}},{conversion:{affiliated:false}},{conversion:{tracking_url:link.replace("900101","900102")}},{detail:{title:"Different shirt"}}]){const f=fixture(p);assert.equal((await f.go()).sent,0);assert.equal(f.posts.length,0);}});
test("USA market uses explicit USD, never payout currency or unknown price",async()=>{for(const [currency,has] of [["USD",true],["INR",false],[undefined,false]]){const f=fixture({offer:{currency,discount_price:29.99,original_price:39.99},campaign:{countries:[{iso:"US"}],payout_currency:"INR"}});assert.equal((await f.go()).sent,1);assert.match(f.posts[0].text,/Market: USA/);assert.equal(f.posts[0].text.includes("Offer price: $29.99"),has);assert.doesNotMatch(f.posts[0].text,/Offer price: ₹/);}});
test("archive/imported product receipts, uncertain CAS and ambiguous send do not retry",async()=>{for(const p of [{offer:{id:990001}},{state:{...state,blocked_offer_ids:[988]}},{state:{...state,receipts:[{offer_id:987,merchant_key:merchantKey(merchant),attempted_ms:now-2*3600000}]}},{reserve:false}]){const f=fixture(p);assert.equal((await f.go()).sent,0);assert.equal(f.posts.length,0);}const z=fixture({send:resp({},429)});assert.equal((await z.go()).status,"send_uncertain");assert.equal((await z.go()).status,"slot_already_attempted");assert.equal(z.posts.length,1);});
test("concurrent same branch revision permits one receipt and one send",async()=>{const f=fixture();const r=await Promise.all([f.go(),f.go()]);assert.equal(r.reduce((a,x)=>a+x.sent,0),1);assert.equal(f.posts.length,1);});
test("Git store requires exact fast-forward update, no force or retry",async()=>{const sha=x=>x.repeat(40),calls=[];const fetcher=async(u,o)=>{const path=new URL(u).pathname;calls.push({path,method:o.method,body:o.body&&JSON.parse(o.body)});if(path.endsWith("/git/trees")&&o.method==="POST")return resp({sha:sha("a")});if(path.endsWith("/git/commits")&&o.method==="POST")return resp({sha:sha("b")});if(path.endsWith("/git/refs/heads/dlo-telegram-receipts"))return resp({},422);throw Error("unexpected");};const g=makeGitStore(env,fetcher);assert.equal(await g.reserve({tree:sha("c"),head:sha("d")},state),false);assert.deepEqual(calls.at(-1).body,{sha:sha("b"),force:false});assert.deepEqual(calls[1].body.parents,[sha("d")]);assert.equal(calls.length,3);});

test("auto manual verify-only converts at most three qualifying active official feed items, no state or sends",async()=>{
 const calls=[],ids=[988,989,990,991,992];
 const result=await verifyFeed({...env,GITHUB_EVENT_NAME:"workflow_dispatch"},{now,verify:async()=>({ready:true}),fetcher:async(raw,o)=>{const u=new URL(raw),path=u.pathname;calls.push({path,method:o.method});assert.equal(u.hostname,"developers.cuelinks.com");
 if(path.endsWith("/offers"))return resp({data:ids.map(id=>({...offer,id})),meta:{page:1,next_page:null}});
 if(path.includes("/offers/")){const oid=Number(path.split("/").at(-1));assert(ids.includes(oid));return resp({data:{...offer,id:oid}});}
 if(path.endsWith("/campaigns/1"))return resp({data:{...c,payout_type:undefined}});if(path.endsWith("/links/convert"))return resp({data:{affiliated:true,original_url:merchant,tracking_url:link,campaign:{id:1}}});throw Error("unexpected");}});
 assert.equal(result.scanned,5);assert.equal(result.checked,3);assert.equal(result.conversion_verified,3);assert.equal(calls.filter(x=>x.method==="POST").length,3);assert(!JSON.stringify(result).includes(link));
 const held=await verifyFeed(env,{now,fetcher:()=>{throw Error("no live");}});assert.equal(held.status,"configuration_hold");
});
test("persistent cursor follows official next page and queues remaining candidates without raw URLs",async()=>{
 const f=fixture({rows:[offer,{...offer,id:989},{...offer,id:990}],nextPage:2});
 assert.equal((await f.go()).sent,1);const next=f.getState();assert.equal(next.scan_page,2);assert.deepEqual(next.pending_offers.map(x=>x.offer_id),[989,990]);assert(!JSON.stringify(next).includes(link));
 const z=fixture({rows:[{...offer,id:990001}],nextPage:2});assert.equal((await z.go()).sent,0);assert.equal(z.getState().scan_page,2);assert.equal(z.posts.length,0);
});

test("all still-live old offers qualify regardless of source age; label ongoing, never fresh",async()=>{
 const old={...offer,created_at:"2026-11-01T08:00:00Z",updated_at:"2026-11-02T09:30:00Z"};
 const f=fixture({offer:old});assert.equal((await f.go()).sent,1);assert.match(f.posts[0].text,/Ongoing verified retailer offer/);assert.doesNotMatch(f.posts[0].text,/Newly listed/);
 const recent=fixture();assert.equal((await recent.go()).sent,1);assert.match(recent.posts[0].text,/Newly listed current retailer offer/);
 const beforeActivation=fixture({offer:{created_at:"2027-01-02T10:30:00Z",updated_at:"2027-01-02T11:40:00Z"}});assert.equal((await beforeActivation.go()).sent,1);assert.match(beforeActivation.posts[0].text,/Ongoing verified retailer offer/);
 const expired=fixture({offer:{...old,end_date:"2027-01-01"}});assert.equal((await expired.go()).sent,0);
});
test("transient first candidate rotates behind later eligible item instead of blocking queue",async()=>{
 const f=fixture({rows:[offer,{...offer,id:989}],detailHttp:{988:resp({},503)},nextPage:2});
 assert.equal((await f.go()).sent,1);
 assert.equal(f.getState().receipts[0].offer_id,989);
 assert.equal(f.getState().pending_offers.length,1);assert.equal(f.getState().pending_offers[0].offer_id,988);assert.equal(f.getState().pending_offers[0].transient_attempts,1);
});
test("repeated transient item is deferred, not permanently blocked, and re-enqueues on next sweep",async()=>{
 const pending={offer_id:988,campaign_id:1,valid_until:offer.end_date,source_created_ms:Date.parse(offer.created_at),source_updated_ms:Date.parse(offer.updated_at),source_title_hash:require("node:crypto").createHash("sha256").update(offer.title).digest("hex"),transient_attempts:1};
 const f=fixture({state:{...state,scan_page:1,pending_offers:[pending]},rows:[offer],detailHttp:{988:resp({},503)}});
 assert.equal((await f.go()).sent,0);assert.equal(f.getState().pending_offers.length,0);assert.equal(f.getState().blocked_offer_ids.length,0);
 const again=fixture({state:f.getState(),rows:[offer]});assert.equal((await again.go()).sent,1);
});

test("commission detail complete; missing/mixed zero, contradictory explicit currency/type, and forbidden fine print held",()=>{
 for(const patch of [
  {payout_categories:undefined},
  {payout_categories:[{name:"Fashion",payout:"0.2",payout_type:"CPS",is_header:false},{name:"Other excluded",payout:"1",payout_type:"CPS",is_header:false}]},
  {payout_currency:"USD"},{payout_type:"CPC"},{important_info_html:"Coupon ABC is not payable."},{important_info_html:"Only specific deals are eligible."}
 ])assert(!positiveApplicable({...c,...patch},offer),JSON.stringify(patch));
 assert(positiveApplicable({...c,payout_type:undefined,payout_currency:undefined},offer));
 assert(positiveApplicable({...c,important_info_html:"<p>No commission on cancelled or returned orders.</p><p>Only coupons listed on Cuelinks are allowed.</p>"},offer));
 assert(!positiveApplicable(c,{...offer,terms:"Coupon XYZ is forbidden."}));
 assert(!positiveApplicable(c,{...offer,terms:"Selected items only."}));
 assert(positiveApplicable(c,{...offer,offer_type:"coupon",coupon_code:"SAVE10",terms:"Use coupon code SAVE10 at checkout."}));
 assert(!positiveApplicable(c,{...offer,offer_type:"coupon",coupon_code:"SAVE10",terms:"Use coupon code OTHER at checkout."}));
 assert(!positiveApplicable(c,{...offer,offer_type:"coupon",coupon_code:"SAVE10",terms:"Use coupon code SAVE10 at checkout; SAVE10 is not payable."}));
});
test("physical product evidence from structured category and actual item path; unknown names accepted, generic offers not",()=>{
 assert(physicalProduct({...offer,title:"Cordless soldering station",categories:[{id:7,name:"Electronics"}]}));
 assert(physicalProduct({...offer,title:"Ceramic bonsai planter",categories:[{id:7,name:"Home & Living"}]}));
 assert(!physicalProduct({...offer,title:"Storewide sale",categories:[{id:7,name:"Shopping"}]}));
 assert(!physicalProduct({...offer,categories:undefined}));
 assert(!physicalProduct({...offer,tracking_url:"https://linksredirect.com/?cid=900101&url="+encodeURIComponent("https://jockey.in/collections/all")}));
});
test("official pagination page/current_page and short page fallbacks; malformed jumps held",()=>{
 assert.equal(pagination({page:2,next_page:3},2,100),3);assert.equal(pagination({current_page:2,next_page:3},2,100),3);
 assert.equal(pagination({current_page:2,next_page:null},2,20),1);assert.equal(pagination(undefined,2,20),1);assert.equal(pagination(undefined,2,100),3);
 assert.equal(pagination({page:2,current_page:3,next_page:3},2,100),0);assert.equal(pagination({page:2,next_page:9},2,100),0);
});

test("natural run reports sanitized source/candidate hold reasons without changing publication gates",async()=>{
 for(const [patch,reason] of [
  [{campaign:{countries:[{iso:"GB"}]}},"campaign_market"],
  [{campaign:{payout_categories:undefined}},"commission_breakdown"],
  [{campaign:{payout:"0"}},"commission_zero_or_unknown"],
  [{campaign:{important_info_html:"Only specific codes are allowed."}},"commission_terms"],
  [{campaign:{media:{allowed:["Social Media","Deals"],disallowed:["Telegram"]}}},"media_telegram_or_api"],
  [{campaign:{domain:"different.com"}},"campaign_domain"],
  [{conversion:{affiliated:false}},"conversion_not_affiliated"],
  [{detail:{title:"Changed title"}},"detail_revision_mismatch"],
 ]){
  const f=fixture(patch),r=await f.go();assert.equal(r.sent,0);assert.equal(r.candidate_holds[reason],1);assert(!JSON.stringify(r).includes(link));assert(!JSON.stringify(r).includes("fixture"));
 }
 const a=fixture({offer:{id:990001}}),ra=await a.go();assert.equal(ra.source_holds.archived,1);assert.equal(ra.sent,0);
 const dup=fixture({state:{...state,blocked_offer_ids:[offer.id]}}),rd=await dup.go();assert.equal(rd.source_holds.archived_or_receipt_duplicate,1);
});
test("manual verification reports precise candidate hold reason, never raw title, ID, URL or key",async()=>{
 const result=await verifyFeed({...env,GITHUB_EVENT_NAME:"workflow_dispatch"},{now,verify:async()=>({ready:true}),fetcher:async(raw,o)=>{const u=new URL(raw),path=u.pathname;
 if(path.endsWith("/offers"))return resp({data:[offer,{...offer,id:990001}],meta:{page:1,next_page:null}});
 if(path.endsWith("/offers/988"))return resp({data:offer});
 if(path.endsWith("/campaigns/1"))return resp({data:{...c,payout_categories:[{name:"Fashion",payout:"0",payout_type:"CPS",is_header:false}]}});
 throw Error("unexpected live operation");}});
 assert.equal(result.conversion_verified,0);assert.equal(result.source_holds.archived,1);assert.equal(result.candidate_holds.commission_mixed_or_unknown,1);assert(!JSON.stringify(result).includes(link));assert(!JSON.stringify(result).includes(offer.title));assert(!JSON.stringify(result).includes("988"));assert(!JSON.stringify(result).includes("fixture"));
});

const integratedEnv={DLO_SOURCE_RELAY_ENABLED:"1",DLO_SOURCE_RELAY_URL:"https://demo-source-worker.fixture.workers.dev/internal/dlo/source",DLO_SOURCE_RELAY_SECRET:"b".repeat(64)};
test("existing primary integrated mode uses one shared official list and persists cursor before own Telegram send",async()=>{
 const f=fixture({integrated:true,nextPage:2,campaign:{payout_currency:"INR"}});
 const r=await f.go(integratedEnv);assert.equal(r.status,"sent");assert.equal(r.relay_status,"accepted");assert.equal(f.calls.filter(x=>x.endsWith("/offers")).length,1);
 assert.equal(f.calls.filter(x=>x==="/internal/dlo/source").length,1);assert.equal(f.getState().relay_cursor.page,2);
 assert.equal(f.getState().receipts.length,1);assert(!JSON.stringify(f.getState()).includes(link));
 assert.equal((await f.go(integratedEnv)).status,"slot_already_attempted");
});
test("relay failure does not block current eligible Telegram delivery; retain retry cursor",async()=>{
 const f=fixture({integrated:true,relayFailure:true,nextPage:2,campaign:{payout_currency:"INR"}});
 const r=await f.go(integratedEnv);assert.equal(r.sent,1);assert.equal(r.relay_status,"held_or_uncertain");
 assert.equal(f.getState().relay_cursor.page,2);assert.equal(f.getState().relay_recovery_cursor.page,1);assert.equal(f.calls.filter(x=>x.endsWith("/offers")).length,1);
});
test("Telegram preflight denial does not stop shared relay or cursor persistence",async()=>{
 const f=fixture({integrated:true,preflight:false,nextPage:2,campaign:{payout_currency:"INR"}});
 const r=await f.go(integratedEnv);assert.equal(r.status,"channel_preflight_hold");assert.equal(r.relay_status,"accepted");assert.equal(f.getState().relay_cursor.page,2);
 assert.equal(f.getState().pending_offers.length,1);assert.equal(f.posts.length,0);
});
test("provider-wide 429 in shared collector stops other Cuelinks checks in same job",async()=>{
 const f=fixture({integrated:true,providerLimit:true});
 const r=await f.go(integratedEnv);assert.equal(r.status,"provider_hold");
 assert.equal(f.posts.length,0);assert.equal(f.calls.filter(x=>x.includes("/channels/")).length,1);
 assert.equal(f.calls.filter(x=>x.endsWith("/offers")).length,0);
});

const pointer=oid=>({offer_id:oid,campaign_id:1,valid_until:offer.end_date,source_created_ms:Date.parse(offer.created_at),source_updated_ms:Date.parse(offer.updated_at),source_title_hash:require("node:crypto").createHash("sha256").update(offer.title).digest("hex")});
test("full pending queue does not advance Telegram cursor; independent relay can proceed",async()=>{
 const f=fixture({integrated:true,preflight:false,nextPage:2,campaign:{payout_currency:"INR"},state:{...state,relay_cursor:{source:"telegram",page:1,offset:0},pending_offers:Array.from({length:300},(_,i)=>pointer(2000+i))}});
 const r=await f.go(integratedEnv);assert.equal(r.relay_status,"accepted");
 assert.equal(f.getState().pending_offers.length,300);assert.equal(f.getState().relay_cursor.page,1);assert.equal(f.getState().relay_recovery_cursor.page,2);assert.equal(f.calls.filter(x=>x.endsWith("/offers")).length,1);
});
test("one free queue slot retains one candidate and exact continuation offset",async()=>{
 const f=fixture({integrated:true,preflight:false,nextPage:2,campaign:{payout_currency:"INR"},rows:[offer,{...offer,id:989}],state:{...state,pending_offers:Array.from({length:299},(_,i)=>pointer(2000+i))}});
 const r=await f.go(integratedEnv);assert.equal(r.relay_status,"accepted");assert.equal(f.getState().pending_offers.length,300);
 assert.deepEqual(f.getState().relay_cursor,{source:"telegram",page:1,offset:1});assert.equal(f.getState().pending_offers.at(-1).offer_id,988);
});
test("recovery ack catches forward cursor without moving it or enqueueing duplicate pointers",async()=>{
 const f=fixture({integrated:true,preflight:false,nextPage:2,campaign:{payout_currency:"INR"},state:{...state,relay_cursor:{source:"telegram",page:2,offset:0},relay_recovery_cursor:{source:"telegram",page:1,offset:0},relay_recovery_turn:true}});
 const r=await f.go(integratedEnv);assert.equal(r.relay_status,"accepted");assert.equal(f.getState().relay_cursor.page,2);assert.equal(f.getState().relay_recovery_cursor,null);assert.equal(f.getState().pending_offers.length,0);
});
test("recovery failure preserves retry location without starving the next forward job",async()=>{
 const f=fixture({integrated:true,relayFailure:true,preflight:false,nextPage:2,campaign:{payout_currency:"INR"},state:{...state,relay_cursor:{source:"telegram",page:2,offset:0},relay_recovery_cursor:{source:"telegram",page:1,offset:0},relay_recovery_turn:true}});
 await f.go(integratedEnv);assert.equal(f.getState().relay_cursor.page,2);assert.equal(f.getState().relay_recovery_cursor.page,1);assert.equal(f.getState().relay_recovery_turn,false);
});

test("official merchant sale and coupon qualify without SKU, never claim item price; exact positive category may differ from unrelated zero",async()=>{
 const sale={title:"20% storewide sale",description:"All products",terms:"Minimum order Rs.999",tracking_url:"https://linksredirect.com/?cid=900101&url="+encodeURIComponent(merchant),categories:[{id:1,name:"Fashion"}],discount_price:199};
 const f=fixture({offer:sale});assert.equal((await f.go()).sent,1);assert.match(f.posts[0].text,/Retailer sale/);assert.doesNotMatch(f.posts[0].text,/Offer price:/);assert.match(f.posts[0].text,/Minimum order/);
 const cp=fixture({offer:{...sale,offer_type:"coupon",coupon_code:"SAVE 10+",terms:"Use coupon code SAVE 10+ at checkout."},campaign:{media:{allowed:["Social Media","Coupons"],disallowed:[]}}});assert.equal((await cp.go()).sent,1);assert.match(cp.posts[0].text,/Coupon: SAVE 10\+/);
 const mixed={...c,payout_categories:[{name:"Fashion",payout:"0.001",payout_type:"CPS",is_header:false},{name:"Shoes",payout:"0",payout_type:"CPS",is_header:false}]};
 assert(positiveApplicable(mixed,offer));assert(!positiveApplicable(mixed,{...offer,...sale}));assert(!positiveApplicable(mixed,{...offer,categories:[{id:2,name:"Shoes"}]}));
 assert(!positiveApplicable({...mixed,payout_categories:[...mixed.payout_categories,{name:"Other",payout:"0",payout_type:"CPS",is_header:false}]},offer));
});
test("private receipt store verifies visibility and full identity before reading any records",async()=>{
 for(const metadata of [{private:false,full_name:"demo-owner/demo-state"},{private:true,full_name:"demo-owner/wrong-state"}]){
  let calls=0;
  const g=makeGitStore(env,async(url,opts)=>{
   calls++;assert.equal(new URL(url).pathname,"/repos/demo-owner/demo-state");
   assert.equal(opts.headers.Authorization,"Bearer fixture");
   return resp(metadata);
  });
  assert.equal(await g.load(),null);assert.equal(calls,1);
 }
});
