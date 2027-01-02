const test=require("node:test"),assert=require("node:assert/strict");
const {createHmac,createHash}=require("node:crypto");
const {collectOfficialRelay,runSignedRelay,signRelay}=require("./dlo-source-relay-sender.cjs");
const now=Date.parse("2027-01-02T12:00:00Z"),m="https://jockey.in/item/42",key="fixture-key",secret="a".repeat(64),path="/internal/dlo/source",url="https://demo-source-worker.fixture.workers.dev"+path;
const cid={telegram:900101,website:900102,facebook:900103},channel={telegram:{id:900101,category:"Telegram",status:"approved",source_url:"https://t.me/DemoDealsChannel"},website:{id:900102,category:"Deal & Coupon Website",status:"approved",source_url:"https://demo-shop.pages.dev/"},facebook:{id:900103,category:"Facebook Page",status:"approved",source_url:"https://www.facebook.com/profile.php?id=90010000000001"}};
const tracking=d=>"https://linksredirect.com/?cid="+cid[d]+"&url="+encodeURIComponent(m);
const offer=d=>({id:99,campaign_id:1,campaign_name:"Jockey",title:"Cotton shirt",description:"Plain cotton shirt",terms:"No restrictions",offer_type:"deal",coupon_code:null,status:"live",categories:[{id:1,name:"Fashion"}],created_at:"2026-11-01T08:00:00Z",updated_at:"2026-11-02T08:30:00Z",start_date:"2027-01-02",end_date:"2027-01-03",tracking_url:tracking(d),currency:"INR",discount_price:299,extraneous:"fixture secret ignored"});
const campaign={id:1,name:"Jockey",domain:"jockey.in",campaign_type:"CPS",access_status:"approved",deeplink_allowed:true,social_media_publishers_allowed:true,countries:[{iso:"IN"}],media:{allowed:["Deals","Facebook"],disallowed:[]},platforms:{allowed:["Web"],disallowed:[]},payout_categories:[],payout:"0.5",payout_currency:"INR",payout_type:"CPS",important_info_html:"<p>No restrictions</p>",secret_field:"do not relay"};
const resp=(j,status=200)=>new Response(JSON.stringify(j),{status});
function fixture(p={}){const calls=[],bodies=[];const fetcher=async(raw,init)=>{
 const u=new URL(raw);calls.push({host:u.hostname,path:u.pathname,method:init.method});assert.equal(init.redirect,"error");
 if(u.href===url){assert.equal(init.method,"POST");assert(!init.headers.Authorization);bodies.push(JSON.parse(init.body));return p.relay||resp({status:"accepted",candidates:1,proofs:1,held:0,retry:0});}
 assert.equal(u.hostname,"developers.cuelinks.com");assert.equal(init.headers.Authorization,"Token "+key);
 if(u.pathname.includes("/channels/")){const d=Object.keys(cid).find(d=>cid[d]===Number(u.pathname.split("/").at(-1)));if(p.rate===d)return resp({},429);return resp({data:{...channel[d],...(p.channels?.[d]||{})}});}
 if(u.pathname.endsWith("/offers")){const d=Object.keys(cid).find(d=>cid[d]===Number(u.searchParams.get("channel_id")));return resp({data:[{...offer(d),...p.offer}],meta:{page:Number(u.searchParams.get("page")),next_page:p.nextPage??null}});}
 if(u.pathname.endsWith("/campaigns/1")){assert.equal(u.searchParams.get("currency"),"INR");return resp({data:{...campaign,...p.campaign}});}
 if(u.pathname.endsWith("/offers/99")){const d=Object.keys(cid).find(d=>cid[d]===Number(u.searchParams.get("channel_id")));return resp({data:{...offer(d),...p.offer,...(p.detail?.[d]||{})}});}
 if(u.pathname.endsWith("/links/convert")){const b=JSON.parse(init.body),d=Object.keys(cid).find(d=>cid[d]===b.channel_id);assert(["website","facebook"].includes(d));assert.equal(b.url,m);return resp({data:{affiliated:true,original_url:m,tracking_url:tracking(d),campaign:{id:1},...(p.conversion?.[d]||{})}});}
 throw Error("unexpected");
 };return {fetcher,calls,bodies};}
test("source selection independent of Telegram approval and pending FB; website proof only",async()=>{
 const f=fixture({channels:{telegram:{status:"pending"},facebook:{status:"pending"}}});
 const x=await collectOfficialRelay({key,fetcher:f.fetcher,clock:()=>now});
 assert.equal(x.report.source,"website");assert.equal(x.report.channel_status.telegram,"waiting_approval");assert.equal(x.report.proofs.website,1);assert.equal(x.report.proofs.facebook,0);assert.equal(x.envelope.candidates.length,1);
 assert.equal(x.envelope.candidates[0].proofs[0].destination,"website");assert(!JSON.stringify(x.envelope).includes("fixture secret"));assert(!JSON.stringify(x.envelope).includes("do not relay"));assert(!JSON.stringify(x.report).includes(tracking("website")));assert.equal(f.calls.filter(c=>c.method==="POST").length,1);
});
test("one source feed and independently qualifying website/FB exact conversion; mismatches fail destination only",async()=>{
 const f=fixture({conversion:{facebook:{tracking_url:tracking("website")}}});
 const x=await collectOfficialRelay({key,fetcher:f.fetcher,clock:()=>now});
 assert.equal(x.report.source,"telegram");assert.equal(x.report.proofs.website,1);assert.equal(x.report.proofs.facebook,0);assert.equal(f.calls.filter(c=>c.path.endsWith("/offers")).length,1);
 const good=fixture();const y=await collectOfficialRelay({key,fetcher:good.fetcher,clock:()=>now});assert.equal(y.report.proofs.website,1);assert.equal(y.report.proofs.facebook,1);assert.equal(y.envelope.candidates[0].proofs.length,2);
});
test("zero/mixed commission, unknown market, bad domain, archive and provider rate fail closed",async()=>{
 for(const p of [{campaign:{payout:"0"}},{campaign:{payout_categories:[{name:"Fashion",payout:"0",payout_type:"CPS",is_header:false}]}},{campaign:{countries:[{iso:"GB"}]}},{campaign:{domain:"different.com"}},{offer:{id:990001}},{rate:"telegram"}]){
  const f=fixture(p);const x=await collectOfficialRelay({key,fetcher:f.fetcher,clock:()=>now});assert.equal(x.envelope,null);assert(!f.calls.some(c=>c.method==="POST"));if(p.rate)assert.equal(f.calls.length,1);
 }
});
test("signed relay default hold and exact private Worker path, canonical HMAC, body no credentials",async()=>{
 const env={DLO_SOURCE_RELAY_ENABLED:"1",GITHUB_REPOSITORY:"demo-owner/demo-automation",GITHUB_REF:"refs/heads/main",GITHUB_EVENT_NAME:"schedule",DLO_SOURCE_RELAY_URL:url,DLO_SOURCE_RELAY_SECRET:secret,CUELINKS_API_KEY:key};
 for(const e of [{DLO_SOURCE_RELAY_ENABLED:""},{DLO_SOURCE_RELAY_URL:"https://demo-shop.pages.dev"+path},{DLO_SOURCE_RELAY_URL:url+"?x=1"},{GITHUB_EVENT_NAME:"workflow_dispatch"}]){const f=fixture();assert.equal((await runSignedRelay({...env,...e},{fetcher:f.fetcher,clock:()=>now})).status,"configuration_hold");assert.equal(f.calls.length,0);}
 const body='{"version":1}',nonce="b".repeat(32),h=signRelay(secret,body,now,nonce),digest=createHash("sha256").update(body).digest("hex");
 assert.equal(h["X-DLO-Signature"],createHmac("sha256",Buffer.from(secret,"hex")).update(["DLO-RELAY-V1","POST",path,String(now),nonce,digest].join("\n")).digest("hex"));
 const f=fixture({channels:{facebook:{status:"pending"}}});const r=await runSignedRelay(env,{fetcher:f.fetcher,clock:()=>now});assert.equal(r.relay,"accepted");assert.equal(r.accepted_proofs,1);assert.equal(f.bodies.length,1);assert(!JSON.stringify(f.bodies).includes(key));assert(!JSON.stringify(r).includes(secret));assert(!JSON.stringify(r).includes(tracking("website")));
 const held=fixture({relay:resp({},503),nextPage:2});const z=await runSignedRelay(env,{fetcher:held.fetcher,clock:()=>now});assert.equal(z.relay,"held_or_uncertain");assert.deepEqual(z.nextCursor,{page:1,offset:0});assert.deepEqual(z.scanCursor,{page:2,offset:0});
});

test("explicit durable partial holds advance; incomplete or legacy response retains cursor",async()=>{
 const env={DLO_SOURCE_RELAY_ENABLED:"1",GITHUB_REPOSITORY:"demo-owner/demo-automation",GITHUB_REF:"refs/heads/main",GITHUB_EVENT_NAME:"schedule",DLO_SOURCE_RELAY_URL:url,DLO_SOURCE_RELAY_SECRET:secret,CUELINKS_API_KEY:key};
 for(const [body,advance] of [
  [{status:"accepted",candidates:1,proofs:1,held:1,retry:0},true],
  [{status:"accepted",candidates:1,proofs:0,held:2,retry:0},true],
  [{status:"accepted",candidates:1,proofs:1,held:0,retry:1},false],
  [{status:"accepted",candidates:1,proofs:1,held:0,retry:0},false],
  [{status:"accepted",candidates:1,proofs:2},false],
  [{status:"accepted",candidates:0,proofs:2,held:0,retry:0},false],
  [{status:"accepted",candidates:1,proofs:1,held:2,retry:0},false]
 ]){
  const f=fixture({relay:resp(body),nextPage:2});const x=await runSignedRelay(env,{fetcher:f.fetcher,clock:()=>now});
  assert.deepEqual(x.nextCursor,{page:advance?2:1,offset:0});
  assert.equal(x.relay,advance?"accepted_with_holds":"held_or_uncertain");
  assert(f.calls.length<=19);assert.equal(f.bodies.length,1);
 }
});

test("bounded rotating sweep covers independently approved channel inventories",async()=>{
 let cursor={page:1,offset:0},sources=[];
 for(let i=0;i<4;i++){
  const f=fixture(),r=await collectOfficialRelay({key,fetcher:f.fetcher,clock:()=>now,cursor,rotateSources:true});
  sources.push(r.report.source);assert.equal(f.calls.filter(c=>c.path.endsWith("/offers")).length,1);
  assert.equal(r.nextCursor.page,1);cursor=JSON.parse(JSON.stringify(r.nextCursor));
 }
 assert.deepEqual(sources,["telegram","website","facebook","telegram"]);
});
test("resume same channel on next page and reset revoked channel cursor safely",async()=>{
 const f=fixture({nextPage:3}),a=await collectOfficialRelay({key,fetcher:f.fetcher,clock:()=>now,cursor:{source:"website",page:2,offset:0},rotateSources:true});
 assert.equal(a.report.source,"website");assert.deepEqual(a.nextCursor,{source:"website",page:3,offset:0});
 const g=fixture({channels:{website:{status:"pending"}}}),b=await collectOfficialRelay({key,fetcher:g.fetcher,clock:()=>now,cursor:{source:"website",page:5,offset:10},rotateSources:true});
 assert.equal(b.report.source,"telegram");assert.equal(b.report.scanned,1);assert.deepEqual(b.nextCursor,{source:"facebook",page:1,offset:0});
});

test("invalid candidate caps fail closed before provider calls",async()=>{
 for(const maxCandidates of [0,5,1.5]){const f=fixture();const x=await collectOfficialRelay({key,fetcher:f.fetcher,clock:()=>now,maxCandidates});assert.equal(x.report.status,"configuration_hold");assert.equal(f.calls.length,0);}
});
